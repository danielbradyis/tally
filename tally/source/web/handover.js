// The hand-over: the labelled columns plus the chosen test, turned into the statistics engine's input. One function for
// every screen (result, figure, report), so a change to the questions or the labels touches this file and its tests,
// never a screen. Contract: docs/jobs/handover-spec/SPEC.md (rule numbers below are its section 3).
//   const run = TallyHandover.build({ cols, labels, chosen, options });
//   cols:    [{ name, cells }], the sheet's columns, cells as typed.
//   labels:  { sheet: { layout: 'long' | 'wide', differs: 'given' | 'kind' | 'when' | 'measurements' (wide: what the
//              columns are), paired: true | false (wide: is a row the same one in every column), readings: 'one' |
//              'several' (readings of one unit), together: true | false (ones kept together in a holder), reached:
//              'each' | 'holder' | 'above' | 'unknown' (where the thing given reached), left: [{ row, col?, why, text }]
//              (rows left out, with the reason; col left out: the whole row), startRepeat: true when each start day
//              was a full repeat of the experiment (the start-day column is then the unit) },
//            cols: [{ role: 'id' | 'given' | 'kind' | 'holder' | 'above' | 'start' | 'source' | 'date' | 'measure' |
//              'covariate' (measured before) | 'event' | 'exposure' | 'none', compare: 'compare' | 'allow', unit, sort:
//              'number' | 'count' | 'yesno' | 'category' | 'score' | 'time', order: [levels low to high], blanks:
//              [{ row, why }], blankWhy }] }; sheet.times: how many times each one was measured
//            or the sheet's old record ({ cols: [{ holds, unit }], marks }): fromSheet() reads it into the same form
//            ('Group' given, 'Animal code' id, 'Measurement' and 'Calculated' measure; marks 'out' and 'died' left out).
//   chosen:  the summary qflow.js keeps of the chooser's pick (id, factors, blocks, summary, ...).
//   options: { control, order, sesoi, level, value } from the plan; and `measure`, the name of the measure column to
//            analyse when the sheet has several (left out: the first).
//   engine:  the loaded engine object, or { unitRows } (engine/results/units.mjs): the engine's own unit means, which
//            the hand-over needs for a door that reads no unit (rule 3). Left out: the engine the page has loaded
//            (window.TallyEngineA). Without either such a run refuses `engine_needed`.
// A run: { ok: true, id, input, options, unit: { level, column, n, rows, averaged? }, left: [{ why, count, rows }],
//          missing: [{ name, count }], columns: { group, measure, id, unit }, notes: [{ code, value? }], warnings: [code] }
//   `input` and `options` are exactly what the engine's A[id](input, options) takes. unit.n is the number of units the
//   engine will count; unit.level 'one', 'holder' or 'bigger'. missing: empty cells without a reason, per group.
// A refusal: { ok: false, reason, detail, rows } (rows: 0-based sheet rows). Codes only: screens turn them into words.
// Everything a run carries from the sheet (names, cell text, reasons) is data: escape it before showing.
// It computes no statistic and reads no page: unit means are the engine's own unitRows.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const NUM = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const own = (o, k) => o !== null && typeof o === 'object' && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const blank = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && Number.isNaN(v));
  /* decimal commas and missing tokens: one rule in identify.js, handover.js and figure-page/study.js (tests/quick-routing-audit.test.mjs keeps the three equal).
     A column with no decimal point and only numbers, missing tokens and comma cells reads its commas as decimals ONLY when at least one cell can only be a decimal
     (0,5 and 12,25; 0,125, since a thousands group never starts with 0). Ambiguous d,ddd cells (1,386) without any unambiguous decimal stay non-decimal so thousands
     separators are never silently divided by 1,000. */
  const MISSING_CELL = /^\s*(na|n\/a|#n\/a|nd|n\.d\.|blq|bloq|nan|null|missing|lod|loq|<\s*lod|<\s*loq|<\s*\d+(?:[.,]\d+)?|\.|-|\u2014|\u2013)\s*$/i;
  const EU_CELL = /^\s*[-+]?\d+,\d+\s*$/, EU_THOUS = /^\s*[-+]?[1-9]\d{0,2},\d{3}\s*$/, EU_DOT = /^\s*[-+]?(?:\d+\.\d+|\.\d+)(?:[eE][-+]?\d+)?\s*$/, EU_WHOLE = /^\s*[-+]?\d+\s*$/;
  function colUsesEuroDecimal(cells) {
    if (!Array.isArray(cells)) return false;
    let sure = 0;
    for (const v of cells) {
      if (typeof v === 'number') { if (!Number.isInteger(v)) return false; continue; }
      if (typeof v !== 'string' || v.trim() === '' || MISSING_CELL.test(v)) continue;
      if (EU_DOT.test(v)) return false;
      if (EU_CELL.test(v)) { if (!EU_THOUS.test(v)) sure++; }
      else if (!EU_WHOLE.test(v)) return false;
    }
    return sure >= 1;
  }
  const euroCell = v => (typeof v === 'string' && EU_CELL.test(v) ? v.replace(',', '.') : v);
  function normalizeEuroCols(cols) {
    return cols.map(c => (c && colUsesEuroDecimal(c.cells) ? Object.assign({}, c, { cells: c.cells.map(euroCell) }) : c));
  }
  /* match data.js lostDigits: a whole number beyond 2^53 whose digits change (a 17-digit ID) or an underflow to 0 stays non-numeric */
  const lostDigits = (s, v) => (v === 0 ? /[1-9]/.test(s.replace(/[eE].*$/, '')) : (Math.abs(v) > Number.MAX_SAFE_INTEGER && /^[+-]?\d+$/.test(s) && BigInt(s.replace(/^\+/, '')) !== BigInt(v)));
  const num = v => { if (typeof v === 'number') return Number.isFinite(v) ? v : NaN; if (typeof v !== 'string' || !NUM.test(v)) return NaN; const s = v.trim(), x = Number(s); return Number.isFinite(x) && !lostDigits(s, x) ? x : NaN; };
  /* rule 5a: names and keys are compared after Unicode NFC, trimming and collapsing inner spaces; capitals count */
  const norm = v => String(v).normalize('NFC').trim().replace(/\s+/g, ' ');
  /* a score typed as words ("none, mild, moderate, severe"): the label's order, low to high, gives each word its place 1, 2, 3 ...; a word not in
     the order is NaN. A score of numbers, or no order, is read as numbers (job allow-for, 6 Dec 2026) */
  const wordsOf = c => (c && c.sort === 'score' && Array.isArray(c.order) && c.order.length >= 2 && c.order.some(l => Number.isNaN(Number(String(l).replace(',', '.')))) ? c.order.map(l => norm(l).toLowerCase()) : null);
  const scoreNum = (c, v) => { const w = wordsOf(c); if (!w) return num(v); const at = w.indexOf(norm(v).toLowerCase()); return at < 0 ? NaN : at + 1; };
  const NONE = [];
  const refuse = (reason, extra) => Object.assign({ ok: false, reason, detail: null, rows: [] }, extra || {});
  const YES = ['yes', '1', 'true'], NO = ['no', '0', 'false'];
  const YN_MISSING = /^\s*(na|n\/a|#n\/a|nd|n\.d\.|nan|null|missing)\s*$/i;
  /* a yes or no as the engine takes it: 1 or 0; a blank or missing token (NA, ND, etc.) is missing (null), never "no"; anything else is undefined and refuses */
  const yn = v => { if (blank(v) || (typeof v === 'string' && YN_MISSING.test(v))) return null; const t = String(v).trim().toLowerCase(); return YES.includes(t) ? 1 : NO.includes(t) ? 0 : undefined; };
  /* a date or a time as something to order by: a number, or a date the browser reads (2026-03-01); NaN when neither */
  /* a calendar date is counted on the clock of the sheet, never the computer's: a date or date-time without a zone (2026-03-25, 2026-03-25T09:00,
     25 Mar 2026) is read as that wall-clock time in UTC, so a day is 864e5 ms across a clock change in any zone (science check, job survival
     extras, 5 Dec 2026: Date.parse reads a zone-less date-time as local time, 25 Mar to 1 Apr 2026 in Europe/London was 6.958 days); a time
     with its own zone (Z, +01:00) is the moment it names */
  const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?)?$/, ZONED = /(?:Z|[+-]\d{2}:?\d{2})$/i;
  const when = v => { if (blank(v)) return NaN; const x = num(v); if (!Number.isNaN(x)) return x; const s = String(v).trim(), m = ISO.exec(s);
    if (m) { const [y, mo, d, h, mi, se, ms] = m.slice(1).map(q => (q === undefined ? 0 : Number(q))); const t = Date.UTC(y, mo - 1, d, h, mi, se, ms ? Number(String(m[7]).padEnd(3, '0')) : 0);
      return new Date(t).getUTCDate() === d && new Date(t).getUTCMonth() === mo - 1 ? t : NaN; }
    const t = Date.parse(s); if (Number.isNaN(t)) return NaN; if (ZONED.test(s)) return t;
    const l = new Date(t); return Date.UTC(l.getFullYear(), l.getMonth(), l.getDate(), l.getHours(), l.getMinutes(), l.getSeconds(), l.getMilliseconds()); };
  /* text a lab sheet may use for a missing value, in a measurement column: read as missing (left out and counted), never refused; any other text that is not a number still refuses */
  const MISSING_TEXT = MISSING_CELL, MISSING_PV = /^(na|n\/a|#n\/a|nd|n\.d\.|blq|bloq|nan|-|\.)$/i;   /* MISSING_PV: the older, narrower list that P-value and grid cells keep */
  let converted = null;   /* the cells of the run being built that held such text: "row,col" -> the text as typed */
  const AVERAGED = 'rows_averaged_within_units';
  /* rule 3: the unit means are the engine's own (units.mjs unitRows); its refusals are handed on with their fields */
  function unitMeans(eng, units, average, cols) {
    if (!eng || typeof eng.unitRows !== 'function') return refuse('engine_needed', { detail: 'unitRows' });
    const r = eng.unitRows(units, average ? 'average' : undefined, cols);
    if (r.reason) return Object.assign(refuse(r.reason), r, { ok: false });
    return Object.assign({ ok: true }, r);
  }
  /* two names that differ only in capitals: [first, second], or null */
  function caseClash(names) {
    const seen = new Map();
    for (const n of names) { const k = n.toLowerCase(); if (seen.has(k) && seen.get(k) !== n) return [seen.get(k), n]; seen.set(k, n); }
    return null;
  }

  /* the doors built so far. k: 1 one group, 2 exactly two, 3 three or more; unit: the door reads `holders` itself
     (engine/results/results.mjs unitDoor); control: takes each-against-one; missing: takes the counts of those that died */
  const DOORS = {
    welch: { k: 2, unit: true, missing: true }, logwelch: { k: 2, unit: true, missing: true }, mannwhitney: { k: 2, unit: true, missing: true },
    welchanova: { k: 3, unit: true, control: true, missing: true }, logwelchanova: { k: 3, unit: true, control: true, missing: true }, kruskal: { k: 3, unit: true, control: true },
    student: { k: 2, unit: false, missing: true }, anova: { k: 3, unit: false },
    onesample: { k: 1, unit: false }, logonesample: { k: 1, unit: false }, wilcoxon1: { k: 1, unit: false },
    /* two-sample tests, job stats-g2-s1, 10 Dec 2026 (families/twosample.js): one value per unit, a unit's rows averaged first (rule 3) */
    yuen: { k: 2, unit: false }, kstwo: { k: 2, unit: false }, moses: { k: 2, unit: false }, wald_wolfowitz: { k: 2, unit: false },
    /* job stats-g2-s2, 10 Dec 2026: the Brunner-Munzel test (families/twosample.js) as the four above; the z-test with a known SD (families/knownsd.js) as the one-sample t-test */
    brunnermunzel: { k: 2, unit: false }, zknown: { k: 1, unit: false },
    /* job stats-g3-s5, 10 Dec 2026 (families/groupmeans.js): Brown and Forsythe's test of means reads `holders` as Welch's ANOVA (the unit stated to
       the engine); the polynomial trend contrasts read no unit, so one value per unit, a unit's rows averaged first (rule 3) */
    brownforsythe: { k: 3, unit: true }, trend_contrasts: { k: 3, unit: false },
    /* job stats-g4-s1, 10 Dec 2026: equivalence by two one-sided tests of two groups (families/equivalence.js), one value per unit; the margins typed on the "You chose" page */
    tost: { k: 2, unit: false }, logtost: { k: 2, unit: false },
    /* job stats-g5-s2, 10 Dec 2026: the post hoc tests of 3 or more groups (families/posthoc.js), one value per unit (a unit's rows averaged first, rule 3);
       Dunnett's test takes the plan's control (the first group when none is named) */
    dunnett: { k: 3, unit: false, control: true }, scheffe: { k: 3, unit: false }, dunnettt3: { k: 3, unit: false }, tamhanet2: { k: 3, unit: false },
    regwq: { k: 3, unit: false }, snk: { k: 3, unit: false }, duncan: { k: 3, unit: false }, gt2: { k: 3, unit: false },
  };
  /* the ids of SPEC section 4 whose family is a later build step */
  const LATER = {
    B3: ['pairedt', 'logpairedt', 'wilcoxon', 'rmanova', 'logrmanova', 'friedman', 'cochranq', 'mcnemar', 'xover', 'logxover', 'xoverrank', 'mainlandgart', 'crossover3', 'crossovertime', 'mixedanova',
      /* job stats-g5-s2: Nemenyi's test after Friedman's, each unit under every condition (families/posthoc.js) */ 'nemenyi'],
    B4: ['twoway', 'logtwoway', 'twowayvar', 'ancova2', 'additive', 'ancova', 'nbtwoway', 'ordinal2', 'threeway', 'logthreeway', 'nbthreeway', 'ordinal3', 'logit2', 'logit3'],
    B5: ['fisher', 'chisq', 'cmh', 'gcmh', 'vanelteren', 'vanelteren3', 'binomial', 'chisqgof', 'nbreg', 'splitsex', 'clusteredcat', 'kaplanmeier', 'stratlogrank', 'vialfrailty', 'coxinteraction', 'icluster', 'cox3'],
    B6: ['pearson', 'spearman', 'blandaltman', 'kappa', 'wkappa', 'fourpl'],
  };
  /* job stats-g6-s1 (row 6.8): the typical error of a test done twice on the same units reads its two trials as the paired tests read two conditions */
  const PAIRED = LATER.B3.concat(['typical_error'],
    /* job stats-g13-s1 (row 13.13): the difference of two paired shares reads its two yes-or-no answers as McNemar's test does (one answer per unit
       under each condition; a holder's answers are never summarised: unit_summary_not_in_engine) */ ['paired_proportion_difference']);
  /* a share of yes per holder (job dead-paths-e2, 6 Dec 2026): the GEE logistic model in place of these tests; these tests on the holder shares */
  const SHARE_GEE = ['welch', 'welchanova', 'additive'], SHARE_A = ['pairedt', 'friedman', 'twoway'];
  /* route A's conditions (two science checks, 6 Dec 2026): a share per holder is a fair value only when every holder (under each condition) has at
     least 2 analysed, the largest holder is no more than twice the smallest, and no share is 0 or 1; else refused, pointing to the model of every
     row with the holder as the cluster. cells: [{ holder, condition (or null), values: [0 or 1, ...] }] -> a refusal or null */
  function shareCheck(cells) {
    const few = cells.find(c => c.values.length < 2);
    if (few) return refuse('holder_share_too_few', { instead: 'clustered', detail: { holder: few.holder, condition: few.condition, n: few.values.length } });
    const ns = cells.map(c => c.values.length), lo = Math.min(...ns), hi = Math.max(...ns);
    if (hi > 2 * lo) return refuse('holder_sizes_differ', { instead: 'clustered', detail: { min: lo, max: hi } });
    const edge = cells.find(c => c.values.every(v => v === c.values[0]));
    if (edge) return refuse('holder_share_0_or_1', { instead: 'clustered', detail: { holder: edge.holder, condition: edge.condition, n: edge.values.length, yes: edge.values[0] === 1 ? edge.values.length : 0 } });
    return null;
  }
  const cellsBy = (recs, keyOf, holderOf, condOf, valOf) => { const m = new Map();
    for (const q of recs) { const k = keyOf(q); if (!m.has(k)) m.set(k, { holder: holderOf(q), condition: condOf(q), values: [] }); m.get(k).values.push(valOf(q)); }
    return [...m.values()]; };
  const XOVER = ['xover', 'logxover', 'xoverrank', 'mainlandgart'], YN_DOORS = ['cochranq', 'mcnemar', 'mainlandgart', /* job stats-g13-s1 */ 'paired_proportion_difference'];
  /* job stats-g4-s1, 10 Dec 2026 (families/equivalence.js): average bioequivalence and the washout check read a 2 x 2 crossover as xover does
     (one list per condition, the subject the unit, the order each had them); the two one-sided tests of two groups take typed margins */
  const G4_TURN = ['average_bioequivalence', 'washout_check'], TURN2 = XOVER.concat(G4_TURN), TOST_IDS = ['tost', 'logtost'];
  const SORTS = ['number', 'count', 'yesno', 'category', 'score', 'time'];

  /* ---- the label record ---- */
  const HOLDS = { Group: 'given', 'Animal code': 'id', Measurement: 'measure', Calculated: 'measure' };
  /* seenalive, founddead (job allow-for, 6 Dec 2026): the last check at which each one was seen alive and the check at which it was found dead (icluster) */
  const ROLES = ['id', 'given', 'kind', 'holder', 'above', 'start', 'source', 'date', 'measure', 'covariate', 'event', 'exposure', 'seenalive', 'founddead', 'none'];
  const MARKS = { out: 'left_out', died: 'died' };
  /* the sheet's old record (table.meta: cols[j].holds, marks "row,col") as labels; today's projects give the input they gave before */
  function fromSheet(meta) {
    const m = isRec(meta) ? meta : {};
    const cols = (Array.isArray(m.cols) ? m.cols : []).map(c => ({ role: isRec(c) && own(HOLDS, c.holds) ? HOLDS[c.holds] : 'none', unit: isRec(c) && c.unit ? String(c.unit) : '' }));
    const left = [];
    if (isRec(m.marks)) for (const k of Object.keys(m.marks)) {
      const at = /^(\d{1,7}),(\d{1,4})$/.exec(k), v = m.marks[k];
      if (at && isRec(v) && own(MARKS, v.kind)) left.push({ row: Number(at[1]), col: Number(at[2]), why: MARKS[v.kind], text: v.text ? String(v.text) : '' });
    }
    left.sort((a, b) => a.row - b.row || a.col - b.col);
    return { sheet: { layout: 'long', left }, cols };
  }
  /* the labels of a sheet as every screen reads them (result, report): the right panel's own (table.meta.labels) once
     it has labelled a column, with the sheet's marks still left out; else the sheet's old record */
  function forSheet(meta) {
    const m = isRec(meta) ? meta : {}, old = fromSheet(m), L = m.labels;
    if (!isRec(L) || !isRec(L.sheet) || !Array.isArray(L.cols) || !L.cols.some(c => isRec(c) && ROLES.includes(c.role) && c.role !== 'none')) return old;
    /* the panel asks of every sheet whether any shared a holder: until that is answered (`together` true or false)
       the unit is not known, and nothing is run on such labels (an Undo can take the answer away) */
    return { sheet: Object.assign({}, L.sheet, { left: (Array.isArray(L.sheet.left) ? L.sheet.left : []).concat(old.sheet.left) }, typeof L.sheet.together === 'boolean' ? {} : { together: 'unanswered' }), cols: L.cols };
  }
  /* any labels -> the one form, one record per column */
  function readLabels(labels, n) {
    let L = isRec(labels) ? labels : {};
    if (!isRec(L.sheet) && (isRec(L.marks) || (Array.isArray(L.cols) && L.cols.some(c => isRec(c) && own(c, 'holds') && !own(c, 'role'))))) L = fromSheet(L);
    const s = isRec(L.sheet) ? L.sheet : {};
    const cols = Array.from({ length: n }, (_, j) => {
      const c = Array.isArray(L.cols) && isRec(L.cols[j]) ? L.cols[j] : {};
      const role = ROLES.includes(c.role) ? c.role : own(HOLDS, c.holds) ? HOLDS[c.holds] : 'none';
      return { role, compare: c.compare === 'allow' ? 'allow' : 'compare', unit: c.unit ? norm(c.unit) : '', sort: SORTS.includes(c.sort) ? c.sort : '', order: Array.isArray(c.order) ? c.order.map(norm) : null, blanksAt: new Map((Array.isArray(c.blanks) ? c.blanks.filter(x => isRec(x) && Number.isInteger(x.row)) : []).map(x => [x.row, x])), blankWhy: c.blankWhy ? String(c.blankWhy) : '' };
    });
    /* the rows left out, by row: a sheet may hold many thousands of marks, and every row asks */
    const leftAt = new Map();
    for (const x of Array.isArray(s.left) ? s.left : []) if (isRec(x) && Number.isInteger(x.row)) { if (!leftAt.has(x.row)) leftAt.set(x.row, []); leftAt.get(x.row).push(x); }
    return { sheet: { layout: s.layout === 'wide' ? 'wide' : 'long', differs: s.differs, paired: s.paired === true, unpaired: s.paired === false, readings: s.readings, together: s.together, reached: s.reached, times: s.times,
      startRepeat: s.startRepeat === true, leftAt, conduct: isRec(s.conduct) ? s.conduct : null }, cols };
  }

  /* ---- which columns: one rule for every screen ---- */
  const bare = name => norm(name).replace(/\s*\([^)]*\)\s*$/, '').toLowerCase();   // "Weight (g)" and "weight" are one name
  /* -> { ok, wide, measures, measure, group, id, holder, above } (column numbers, -1 when there is none) or a refusal.
     options.measure: the name of the measure to analyse; options.order: the group names, which pick the group column
     when several columns say what was given. */
  function find(arg) {
    const a = arg || {}, cols = a.cols, o = isRec(a.options) ? a.options : {};
    if (!Array.isArray(cols) || cols.some(c => !isRec(c) || !Array.isArray(c.cells))) return refuse('bad_input', { detail: 'cols' });
    const w = locate(cols, readLabels(a.labels, cols.length), o);
    return w.ok ? { ok: true, wide: w.wide, measures: w.measures, measure: w.measure, group: w.group, id: w.id, holder: w.holder, above: w.above, ...(w.seenAlive >= 0 ? { seenAlive: w.seenAlive } : {}), ...(w.foundDead >= 0 ? { foundDead: w.foundDead } : {}) } : w;
  }
  function locate(cols, L, o) {
    const at = role => L.cols.map((c, j) => (c.role === role ? j : -1)).filter(j => j >= 0);
    /* deaths seen only at checks (icluster) have no measurement column: the day last seen alive stands in for it */
    const measures = at('measure').length ? at('measure') : at('seenalive');
    if (!measures.length) return refuse('label_missing', { detail: 'measure' });
    const wide = L.sheet.layout === 'wide' && (L.sheet.differs === undefined || L.sheet.differs === 'given' || L.sheet.differs === 'kind');
    /* the measure named, by its whole name first ("Weight (g)" before "Weight (mg)"); a name that fits none refuses, never the first instead */
    let measure = measures[0];
    if (o.measure !== undefined && o.measure !== null) {
      const exact = measures.find(j => norm(cols[j].name) === norm(o.measure)), named = exact !== undefined ? exact : norm(o.measure) === '' ? undefined : measures.find(j => bare(cols[j].name) === bare(o.measure));
      if (named === undefined) return refuse('measure_not_found', { detail: { measure: String(o.measure) } });
      measure = named;
    }
    const compared = role => at(role).filter(j => L.cols[j].compare !== 'allow');
    const cand = compared('given').length ? compared('given') : compared('kind');
    const names = Array.isArray(o.order) ? o.order.filter(x => !blank(x)).map(norm) : [];
    const holdsAll = j => { const seen = new Set(cols[j].cells.filter(v => !blank(v)).map(norm)); return names.every(n => seen.has(n)); };
    const fit = names.length ? cand.find(holdsAll) : undefined;
    const first = r => (at(r).length ? at(r)[0] : -1);
    return { ok: true, wide, measures, measure, group: wide ? -1 : fit !== undefined ? fit : cand.length ? cand[0] : -1, id: first('id'), holder: first('holder'), above: first('above'), date: first('date'), event: first('event'), exposure: first('exposure'), start: first('start'), seenAlive: first('seenalive'), foundDead: first('founddead'), at,
      name: j => norm(cols[j].name === undefined || cols[j].name === null ? '' : cols[j].name) };
  }

  /* ---- rule 5b: the columns themselves ---- */
  function duplicateNames(cols) {
    const seen = new Map();
    for (let j = 0; j < cols.length; j++) {
      const n = norm(cols[j].name === undefined || cols[j].name === null ? '' : cols[j].name);
      if (n === '') continue;
      if (seen.has(n)) return { name: n, columns: [seen.get(n), j] };
      seen.set(n, j);
    }
    return null;
  }
  /* a compared column whose values repeat other compared columns (a pooled "Mixed" column beside Male and Female):
     every cell of it equals the cell of ONE other compared column in the same row, or its values are those of two
     others taken together. -> the column number, or -1 */
  function repeats(cols, js) {
    const vals = j => cols[j].cells.filter(v => !blank(v)).map(norm);
    const V = new Map(js.map(j => [j, vals(j)]));
    const bag = xs => xs.slice().sort().join('\u0001');
    for (const j of js.slice().reverse()) {
      const mine = V.get(j);
      if (mine.length < 2) continue;
      const rowwise = js.some(i => i !== j && cols[j].cells.every((v, r) => blank(v) || (!blank(cols[i].cells[r]) && norm(cols[i].cells[r]) === norm(v))));
      if (rowwise) return j;
      const others = js.filter(i => i !== j);
      for (let x = 0; x < others.length; x++) for (let y = x + 1; y < others.length; y++) {
        const both = V.get(others[x]).concat(V.get(others[y]));
        if (V.get(others[x]).length && V.get(others[y]).length && both.length === mine.length && bag(both) === bag(mine)) return j;
      }
    }
    return -1;
  }

  const FACTOR3 = ['threeway', 'logthreeway', 'nbthreeway', 'ordinal3', 'logit3'];
  /* ---- rule 7: the labels must agree with the choice ---- */
  function guard(L, ch, where) {
    const roles = L.cols.map(c => c.role), n = f => L.cols.filter(f).length;
    const compared = n(c => (c.role === 'given' || c.role === 'kind') && c.compare !== 'allow') + (where.wide ? 1 : 0);
    const allowed = n(c => (c.role === 'start' && !L.sheet.startRepeat) || c.role === 'source' || ((c.role === 'given' || c.role === 'kind') && c.compare === 'allow'));
    const no = (missing, found, needed) => refuse('labels_and_choice_disagree', { detail: { missing, found, needed } });
    if (ch.factors === 'two' && compared < 2) return no('column_to_compare', compared, 2);
    /* cox3 from the question flow's three-question route (choice.js): the third factor is passed as a block (its column is the one f3 names,
       factors 'three'); it is the model's third factor, a column to compare, never something to allow for (job wiring-followups, 5 Dec 2026);
       the same for the negative binomial, proportional-odds and logistic models of that route (job dead-ends, 5 Dec 2026) */
    const third = (ch.id === 'cox3' || FACTOR3.includes(ch.id)) && ch.factors === 'three' && !!ch.f3;
    const blocks = Array.isArray(ch.blockRoles) ? ch.blockRoles.filter(b => isRec(b) && b.role !== 'covariate' && !(third && b.col === String(ch.f3))).length : Number.isInteger(ch.blocks) ? Math.max(0, ch.blocks - (third ? 1 : 0)) : 0;
    if (blocks > allowed) return no('column_to_allow_for', allowed, blocks);
    if (ch.f3 && (ch.factors === 'two' || third) && FACTOR3.concat('cox3').includes(ch.id) && compared < 3) return no('column_to_compare', compared, 3);
    if (ch.cluster && !roles.includes('holder')) return no('holder', 0, 1);
    /* the choice summarises by holder: a holder (or what stands above it) must be labelled, else rows would be counted as units */
    if (ch.summary && ch.summary !== 'median' && !roles.includes('holder') && !(L.sheet.startRepeat && roles.includes('start'))) return no('holder', 0, 1);
    if (ch.start && !roles.includes('covariate')) return no('covariate', 0, 1);
    if ((PAIRED.includes(ch.id) || G4_TURN.includes(ch.id) || ch.inTurn) && !roles.includes('id') && !(L.sheet.layout === 'wide' && L.sheet.paired)) return no('id', 0, 1);
    return null;
  }

  /* ---- rule 1: the unit comes from the labels, never guessed. -> { level, ucol, average } or a refusal ---- */
  function unitOf(L, where, ch, notes, warnings) {
    const S = L.sheet, groupsSideBySide = S.layout === 'wide' && !S.paired && where.wide;
    const apart = j => refuse('layout_cannot_name_the_unit', { detail: { column: where.name(j) } });   // columns as groups: a row is not one unit, so no column can say which holder a value came from
    let level = 'one', ucol = -1, average = false;
    if (S.startRepeat && where.start >= 0) {
      /* N14b: each start was a full repeat of the experiment, so the start (a culture run, a day) is the unit */
      if (groupsSideBySide) return apart(where.start);
      level = 'bigger'; ucol = where.start; average = true;
    } else if (where.holder >= 0 && S.together !== false) {
      if (groupsSideBySide) return apart(where.holder);
      const reached = S.reached === undefined || S.reached === null ? 'unknown' : S.reached;
      if (reached === 'each') { warnings.push('holders_shared_not_modelled'); ucol = where.id; average = S.readings === 'several'; }
      else if (reached === 'above') { if (where.above < 0) return refuse('label_missing', { detail: 'above' }); level = 'bigger'; ucol = where.above; average = true; }
      else if (reached === 'holder' || reached === 'unknown') { level = 'holder'; ucol = where.holder; average = true; if (reached === 'unknown') notes.push({ code: 'taken_as', value: 'holder_is_the_unit' }); }
      else return refuse('bad_input', { detail: 'reached' });
    } else if (S.reached === 'above' && where.above >= 0 && S.together === false) {
      /* each one on its own, and what was given was the room's own condition (panel.js C29): the room is the unit */
      if (groupsSideBySide) return apart(where.above);
      level = 'bigger'; ucol = where.above; average = true;
    } else if (S.together === 'unanswered') {
      return refuse('label_missing', { detail: 'together' });
    } else if (S.together === true && where.holder < 0) {
      /* kept together, and no column says which holder (the column was deleted, or an Undo took it): the ones in a
         holder are never counted one by one (review of 27 Nov 2026: 40 larvae for 8 cages) */
      return refuse('label_missing', { detail: 'holder' });
    } else if (!groupsSideBySide && where.id >= 0) { ucol = where.id; average = S.readings === 'several'; }
    if (ch.summary === 'median') return refuse('unit_summary_not_in_engine', { detail: { summary: 'median' } });
    /* a share of yes per holder goes through the door that reads the holder, never as a fraction to a test of numbers (rule 3) */
    /* (job dead-paths-e2, two science checks, 6 Dec 2026: Welch, Welch ANOVA and the additive model run as the GEE logistic model on the rows,
       the holder the cluster (shareGee); paired t, Friedman and two-way ANOVA run on the holder shares under the decided conditions (SHARE_A)) */
    if (ch.summary === 'share' && !SHARE_GEE.includes(ch.id) && !SHARE_A.includes(ch.id)) return refuse('unit_summary_not_in_engine', { instead: 'clustered', detail: { summary: 'share', outcome: 'binary' } });
    /* a holder that holds both sexes, each sex summarised apart inside it: the engine's unit mean is the plain mean of the rows, another number */
    /* (splitsex is that summary: its engine door takes the rows with holder and sex and averages each sex apart; job dead-ends, 5 Dec 2026) */
    if (ch.sexWithin && ch.id !== 'splitsex') return refuse('unit_summary_not_in_engine', { detail: { summary: 'sex_within_holder' } });
    return { level, ucol, average };
  }
  /* rule 5b for columns set side by side (groups, conditions, raters): a refusal or null */
  function sideBySide(cols, L, js, name, paired) {
    /* paired conditions may hold the same values (nothing changed); only columns of separate groups are checked for repeats */
    const rep = paired ? -1 : repeats(cols, js); if (rep >= 0) return refuse('column_repeats_others', { detail: { column: name(rep) } });
    const withUnit = js.filter(j => L.cols[j].unit !== ''), other = withUnit.find(j => L.cols[j].unit !== L.cols[withUnit[0]].unit);
    if (other !== undefined) return refuse('units_differ', { detail: { columns: [name(withUnit[0]), name(other)], units: [L.cols[withUnit[0]].unit, L.cols[other].unit] } });
    return null;
  }

  /* ---- one group, two or more groups (SPEC section 4, first row) ---- */
  function groupsFamily(cols, L, ch, o, where, eng) {
    const id = String(ch.id), door = DOORS[id], S = L.sheet, name = j => norm(cols[j].name === undefined || cols[j].name === null ? '' : cols[j].name);
    const notes = [], warnings = [], leftBy = new Map(), by = new Map();
    const leave = (why, r) => { if (!leftBy.has(why)) leftBy.set(why, []); leftBy.get(why).push(r); };
    const group = n => { if (!by.has(n)) by.set(n, { values: [], rows: [], units: [], missing: 0, died: 0, lost: new Set(), lostN: 0 }); return by.get(n); };
    /* a row left out (N20, or the sheet's old marks): on this measure, on its id, or the whole row */
    const marked = (r, j) => (S.leftAt.get(r) || NONE).find(x => x.col === undefined || x.col === null || x.col === j || (where.id >= 0 && x.col === where.id));
    const blankWhy = (r, j) => { const b = L.cols[j].blanksAt.get(r); return b && b.why ? String(b.why) : L.cols[j].blankWhy || 'blank'; };

    const U = unitOf(L, where, ch, notes, warnings); if (U.ok === false) return U;
    const { level, ucol, average } = U;

    /* one reading: left out with its reason, missing, refused, or kept */
    let bad = null;
    const take = (r, j, g, unit) => {
      const v = cols[j].cells[r], m = marked(r, j);
      if (m) { leave(m.why ? String(m.why) : 'left_out', r); if (m.why === 'died') g.died++; return; }
      if (blank(v)) { const why = blankWhy(r, j); leave(why, r); if (why === 'blank') { g.missing++; if (unit !== undefined && unit !== null) g.lost.add(unit); else g.lostN++; } if (why === 'died') g.died++; return; }
      if (unit === null) return;
      const x = scoreNum(L.cols[j], v);
      if (Number.isNaN(x)) { bad = bad || refuse(wordsOf(L.cols[j]) ? 'value_not_a_level' : 'values_not_numbers', { detail: { column: name(j), value: String(v) }, rows: [r] }); return; }
      g.values.push(x); g.rows.push(r); g.units.push(unit);
    };

    let groupCol = -1, y = where.measure;
    if (where.wide) {
      /* the columns are the groups; a row is not one unit (N8w "No"), so no id or holder is read */
      if (S.paired) return refuse('labels_and_choice_disagree', { detail: { missing: 'unpaired_layout', found: 'paired', needed: 'unpaired' } });
      const js = where.measures;
      const side = sideBySide(cols, L, js, name); if (side) return side;
      y = -1;
      for (const j of js) {
        const g = group(name(j));
        /* a shorter column is not missing data: a blank counts only with a reason (N19) or a mark */
        cols[j].cells.forEach((v, r) => { if (blank(v) && !marked(r, j) && !L.cols[j].blanksAt.has(r) && !(converted && converted.has(r + ',' + j))) return; take(r, j, g, undefined); });
      }
    } else {
      if (door.k > 1 && where.group < 0) return refuse('label_missing', { detail: 'given' });
      groupCol = door.k === 1 ? -1 : where.group;
      const rows = Math.max(0, ...cols.map(c => c.cells.length));
      for (let r = 0; r < rows; r++) {
        const gv = groupCol < 0 ? name(y) || '1' : cols[groupCol].cells[r], v = cols[y].cells[r];
        if (groupCol >= 0 && blank(gv) && blank(v)) continue;
        if (groupCol < 0 && blank(v) && !marked(r, y) && (where.id < 0 || blank(cols[where.id].cells[r]))) continue;
        if (blank(gv)) { leave('no_group', r); continue; }
        const g = group(norm(gv));
        let unit;
        if (where.id >= 0 && blank(cols[where.id].cells[r])) unit = null;
        else if (ucol >= 0 && blank(cols[ucol].cells[r])) unit = null;
        else unit = ucol >= 0 ? norm(cols[ucol].cells[r]) : undefined;
        take(r, y, g, unit);
        /* rule 5a: a value beside a blank id or holder is left out and counted, never analysed without its unit */
        if (unit === null && !marked(r, y) && !blank(v)) leave(where.id >= 0 && blank(cols[where.id].cells[r]) ? 'no_id' : 'no_holder', r);
      }
    }
    if (bad) return bad;
    let names = [...by.keys()];
    const clash = caseClash(names); if (clash) return refuse('names_differ_only_in_case', { detail: { what: 'group', names: clash } });
    if (ucol >= 0) { const c = caseClash(names.flatMap(n => by.get(n).units)); if (c) return refuse('names_differ_only_in_case', { detail: { what: ucol === where.id ? 'id' : 'holder', names: c } }); }

    /* rule 6: the plan's order, else first appearance */
    if (o.order !== undefined && o.order !== null) {
      const want = Array.isArray(o.order) ? o.order.map(x => (blank(x) ? '' : norm(x))) : null;
      if (!want || want.length !== names.length || new Set(want).size !== want.length || !want.every(n => by.has(n))) return refuse('order_not_the_groups', { detail: { groups: names } });
      names = want;
    }

    /* rule 1a: a holder label is read within the value of the thing given when it reached the whole holder */
    if (level !== 'one') {
      const seen = new Map();
      let reused = false;
      for (const n of names) for (const u of new Set(by.get(n).units)) { if (seen.has(u) && seen.get(u) !== n) reused = true; seen.set(u, n); }
      if (reused) { for (const n of names) { const g = by.get(n); g.units = g.units.map(u => u + ' (' + n + ')'); } notes.push({ code: 'holder_labels_read_within_groups' }); }
    }
    const rows = names.reduce((s, n) => s + by.get(n).values.length, 0);
    const n = ucol >= 0 ? names.reduce((s, x) => s + new Set(by.get(x).units).size, 0) : rows;
    const several = ucol >= 0 && n < rows;
    /* rule 3: a door that reads no unit gets one value per unit, the engine's own unit means */
    let meant = false;
    if (several && !door.unit) {
      for (const x of names) {
        const g = by.get(x), m = unitMeans(eng, g.units, average, [{ values: g.values, how: 'mean' }]);
        if (!m.ok) return m;
        g.values = m.cols[0];
      }
      meant = true; warnings.push(AVERAGED);
    }

    const options = {};
    if (door.unit && ucol >= 0 && average) options.duplicates = 'average';
    if (o.control !== undefined && o.control !== null && o.control !== '') {
      const at = names.indexOf(norm(o.control));
      if (!door.control || names.length < 3 || at < 0) return refuse('control_not_a_group', { detail: { control: String(o.control) } });
      options.control = at;
    }
    if (o.sesoi !== undefined && o.sesoi !== null) options.sesoi = o.sesoi;
    /* equivalence by two one-sided tests (job stats-g4-s1; families/equivalence.js): the margins typed on the "You chose" page, never a default
       (in the data's units for tost, as ratios for logtost); the one-sided level the plan's (0.05 gives the 90% interval) */
    if (TOST_IDS.includes(id)) {
      const lg = id === 'logtost', lo = lg ? ch.equivRatioLower : ch.equivLower, hi = lg ? ch.equivRatioUpper : ch.equivUpper, isNum = v => typeof v === 'number' && Number.isFinite(v);
      if (!isNum(lo) || !isNum(hi)) return refuse('no_margins');
      options.margins = [lo, hi];
      options.alpha = isNum(o.alpha) && o.alpha > 0 && o.alpha < 0.5 ? o.alpha : 0.05;
    }
    if (door.k === 1) {
      /* the value the column is held against: the plan's option, else the one the questions set (qflow.js chosen: fixed) */
      /* the z-test with a known SD (job stats-g2-s2): its own reference value and known SD, typed when it is chosen (families/knownsd.js), else the plan's value */
      const zk = id === 'zknown', fin = v => typeof v === 'number' && Number.isFinite(v);
      const value = o.value !== undefined && o.value !== null ? o.value : zk && fin(ch.zValue) ? ch.zValue : ch.fixed;
      if (typeof value !== 'number' || !Number.isFinite(value)) return zk ? refuse('no_fixed_value') : refuse('option_missing', { detail: 'value' });
      options.value = value;
      if (zk) { const sd = o.knownSd !== undefined && o.knownSd !== null ? o.knownSd : ch.knownSd; if (!(fin(sd) && sd > 0)) return refuse('no_known_sd'); options.knownSd = sd; }
    }
    /* rule 5: those that died go to the door that takes them, counted in the unit the door counts (so never beside unit means) */
    const died = names.map(x => by.get(x).died), whys = [...leftBy.keys()].filter(w => w !== 'no_group');
    if (whys.length) {
      if (door.missing && !several && level === 'one' && whys.every(w => w === 'died') && (door.k === 2 ? names.length === 2 : names.length >= 3)) options.missing = { counts: died, reason: 'died' };
      else notes.push({ code: 'left_out_not_passed_to_the_test' });
    }

    const groups = names.map(x => { const g = by.get(x), out = { name: x, values: g.values }; if (door.unit && ucol >= 0) out.holders = g.units; return out; });
    const unit = { level, column: ucol >= 0 ? name(ucol) : null, n, rows };
    /* units, not readings: a holder with a reading left in is still a unit of the test; a holder all of whose readings were blank is left out (step 1, 29 Nov 2026) */
    withMissing(unit, names.reduce((a, x) => { const g = by.get(x), kept = new Set(g.units); return a + g.lostN + [...g.lost].filter(u => !kept.has(u)).length; }, 0));
    if (several && (options.duplicates === 'average' || meant)) unit.averaged = true;
    return {
      ok: true, id, input: door.k === 1 ? groups[0] || { name: name(y), values: [] } : groups, options, unit,
      left: [...leftBy.entries()].map(([why, rs]) => ({ why, count: rs.length, rows: rs })),
      missing: names.map(x => ({ name: x, count: by.get(x).missing })),
      columns: { group: groupCol, measure: y, id: where.id, unit: ucol }, notes, warnings, idName: where.id >= 0 ? name(where.id) : '',
    };
  }

  /* the count of units left out because a value is missing goes in the unit record, only when there is one (step 1, 29 Nov 2026) */
  const withMissing = (unit, n) => { if (n > 0) unit.leftMissing = n; return unit; };

  /* what every family shares: the notes, the warnings, the rows left out, and the run put together */
  function sheetOf(cols, L, where) {
    const leftBy = new Map(), S = L.sheet, gone = new Set();
    const name = j => norm(cols[j].name === undefined || cols[j].name === null ? '' : cols[j].name);
    return {
      S, name, notes: [], warnings: [], leftBy, rows: Math.max(0, ...cols.map(c => c.cells.length)),
      cell: (j, r) => cols[j].cells[r],
      leave: (why, r) => { if (!leftBy.has(why)) leftBy.set(why, new Set()); leftBy.get(why).add(r); },
      marked: (r, j) => (S.leftAt.get(r) || NONE).find(x => x.col === undefined || x.col === null || x.col === j || (where.id >= 0 && x.col === where.id)),
      blankWhy: (r, j) => { const b = L.cols[j].blanksAt.get(r); return b && b.why ? String(b.why) : L.cols[j].blankWhy || 'blank'; },
      bad: (kind, j, r, v) => refuse(kind, { detail: { column: name(j), value: String(v) }, rows: [r] }),
      /* the units left out because a value is missing (step 1, 29 Nov 2026): a family that counts them by unit puts them in gone, else the rows
         left out as blank or incomplete are the units (a row is a unit) */
      gone,
      run: (id, input, options, unit, columns) => ({ ok: true, id, input, options, unit: withMissing(unit, gone.size || [...leftBy].filter(([w]) => w === 'blank' || w === 'incomplete').reduce((a, [, rs]) => a + rs.size, 0)),
        left: [...leftBy.entries()].map(([why, rs]) => ({ why, count: rs.size, rows: [...rs].sort((a, b) => a - b) })), columns, notes: null, warnings: null, idName: where.id >= 0 ? name(where.id) : '' }),
    };
  }
  const done = (X, run) => Object.assign(run, { notes: X.notes, warnings: X.warnings });

  /* ---- the analysis ledger (16 Dec 2026): ONE account of every outcome, made here once and read by every page ----
     run.ledger, on every run that reads the datasheet:
       { version: 1, measure: [names read], level: 'row' | 'cell' | 'unit', within: bool,
         entered, analysed, omitted: { total, excluded, unassigned, incomplete, blank },   entered === analysed + omitted.total
         perGroup: [{ name, entered, analysed, missing, excluded, unassigned }],
         testedGroups: [names], omittedGroups: [{ name, entered }],
         omittedUnits: [{ id, group, rows: [0-based], reason, reasons: [...], text, on: [columns marked] }],
         subunits: { one: 'row', entered, analysed } | null   (several rows in one unit: a cage, a sample's wells),
         consistent: bool, engineN, disagree: [rows the sheet says are out but the run analysed] }
     Every unit is counted once, under its first reason in this order: excluded (a mark on the row, on a column the test
     reads, or on the value), unassigned (no group, id or holder), incomplete (a reading of the unit missing), blank.
     A mark on any column the test reads (group, id, holder, date, event, ...) leaves the whole row out (promoteMarks):
     never only the measurement and the id. The report, the ARRIVE table and the figure read this record; none recounts. */
  const LEDGER_PRIORITY = ['excluded', 'unassigned', 'incomplete', 'blank'];
  const UNASSIGNED_WHY = ['no_group', 'no_id', 'no_holder', 'no_date'];
  const ALIGNED_IDS = ['pearson', 'spearman', 'blandaltman', 'kappa', 'wkappa', 'symmetry'];
  /* the columns a test reads besides its measurement: a test of groups reads the group, the id, the holder and what stands above it;
     every other test reads every labelled column (a second question, a covariate, a date, an event, ...) */
  function activeCols(L, where, id) {
    const out = new Set();
    if (own(DOORS, id) && !G5S3_GROUPS.includes(id)) { for (const j of [where.group, where.id, where.holder, where.above]) if (Number.isInteger(j) && j >= 0) out.add(j); return out; }
    L.cols.forEach((c, j) => { if (c.role !== 'none' && c.role !== 'measure') out.add(j); });
    return out;
  }
  /* a mark on a column the test reads becomes a mark on the whole row (every family already leaves such a row out) */
  function promoteMarks(L, active) {
    if (!active.size) return;
    for (const [r, xs] of L.sheet.leftAt) if (xs.some(x => Number.isInteger(x.col) && active.has(x.col))) L.sheet.leftAt.set(r, xs.map(x => (Number.isInteger(x.col) && active.has(x.col) ? Object.assign({}, x, { col: undefined, on: x.col }) : x)));
  }
  const markText = x => { const t = x.text != null && String(x.text).trim() ? x.text : x.reason != null && String(x.reason).trim() ? x.reason : x.why; return t == null ? '' : String(t).trim(); };
  function ledgerOf(cols, L, where, run, id, converted0) {
    const S = L.sheet, wide = !!where.wide, rows = Math.max(0, ...cols.map(c => c.cells.length));
    const cell = (j, r) => (Number.isInteger(j) && j >= 0 && cols[j] ? cols[j].cells[r] : undefined), name = j => norm(cols[j].name == null ? '' : cols[j].name);
    const rc = run && isRec(run.columns) ? run.columns : {};
    const M = ALIGNED_IDS.includes(id) ? where.measures.slice(0, 2) : wide ? where.measures.slice() : [Number.isInteger(rc.measure) && rc.measure >= 0 ? rc.measure : where.measure];
    const gcol = wide ? -1 : run ? (Number.isInteger(rc.group) ? rc.group : -1) : where.group;
    const ucol = wide ? -1 : Number.isInteger(rc.unit) && rc.unit >= 0 ? rc.unit : -1;
    const idc = Number.isInteger(where.id) ? where.id : -1;
    const conv = converted0 instanceof Map ? converted0 : new Map();
    const markAt = (r, j) => (S.leftAt.get(r) || NONE).find(x => x.col === undefined || x.col === null || (j === undefined ? M.includes(x.col) : x.col === j));
    const blankText = (r, j) => { const b = L.cols[j] && L.cols[j].blanksAt.get(r); return conv.get(r + ',' + j) || (b ? markText(b) : ''); };
    const whys = new Map();
    for (const x of run && Array.isArray(run.left) ? run.left : []) for (const r of x.rows || []) { if (!whys.has(r)) whys.set(r, new Set()); whys.get(r).add(String(x.why)); }
    const units = new Map(), order = [];
    const unit = (key, init) => { if (!units.has(key)) { units.set(key, Object.assign({ rows: [], reasons: new Set(), text: '', on: new Set(), analysed: 0, omitted: 0 }, init)); order.push(key); } return units.get(key); };
    const disagree = [];
    const pick = set => LEDGER_PRIORITY.find(x => set.has(x)) || null;
    if (wide && !S.paired) {
      /* the columns are the groups: each value is a unit; a shorter column is not missing data */
      for (const j of M) for (let r = 0; r < rows; r++) {
        const v = cell(j, r), m = markAt(r, j);
        if (blank(v) && !m && !(L.cols[j] && L.cols[j].blanksAt.has(r)) && !conv.has(r + ',' + j)) continue;
        const u = unit(r + ',' + j, { group: name(j), id: name(j) + ' ' + (r + 1), cond: null });
        u.rows.push(r);
        if (m) { u.reasons.add('excluded'); u.text = u.text || markText(m); if (Number.isInteger(m.on)) u.on.add(m.on); else if (Number.isInteger(m.col)) u.on.add(m.col); }
        else if (blank(v)) { u.reasons.add('blank'); u.text = u.text || blankText(r, j); }
        if (u.reasons.size) u.omitted++; else u.analysed++;
      }
    } else {
      const holderWithin = !!(run && Array.isArray(run.notes) && run.notes.some(x => x && x.code === 'holder_labels_read_within_groups'));
      const gOfUnit = where.group >= 0 ? where.group : gcol;
      for (let r = 0; r < rows; r++) {
        const m = markAt(r);
        const vals = M.map(j => cell(j, r)), named = [gcol, ucol, idc].some(j => j >= 0 && !blank(cell(j, r)));
        if (vals.every(blank) && !named && !m && !whys.has(r) && !M.some(j => conv.has(r + ',' + j))) continue;
        const ub = ucol >= 0 && blank(cell(ucol, r));
        const key = ucol >= 0 && !ub ? norm(cell(ucol, r)) + (holderWithin && gOfUnit >= 0 ? '\u0001' + norm(cell(gOfUnit, r) == null ? '' : cell(gOfUnit, r)) : '') : 'row:' + r;
        const u = unit(key, { group: gOfUnit >= 0 && !blank(cell(gOfUnit, r)) ? norm(cell(gOfUnit, r)) : '', id: idc >= 0 && !blank(cell(idc, r)) ? norm(cell(idc, r)) : ucol >= 0 && !ub ? norm(cell(ucol, r)) : 'row ' + (r + 1), cond: [] });
        u.rows.push(r);
        const rs = new Set(), w = whys.get(r) || new Set();
        if (m) { rs.add('excluded'); u.text = u.text || markText(m); if (Number.isInteger(m.on)) u.on.add(m.on); else if (Number.isInteger(m.col)) u.on.add(m.col); }
        if ([...w].some(x => UNASSIGNED_WHY.includes(x)) || (gcol >= 0 && blank(cell(gcol, r))) || ub || (idc >= 0 && !(wide && S.paired) && blank(cell(idc, r)) && !vals.every(blank))) rs.add('unassigned');
        if (w.has('incomplete') || (M.length > 1 && vals.some(blank) && !vals.every(blank))) rs.add('incomplete');
        if (vals.every(blank) || (M.length === 1 && blank(vals[0]))) { rs.add('blank'); const j0 = M.find(j => blankText(r, j)); if (j0 !== undefined) u.text = u.text || blankText(r, j0); }
        /* the run's own record wins on whether the row was used; a row it left out for a reason the sheet does not show still counts as left out */
        /* a row with no value in any column read is never analysed: entered and left out even when a family passed over it without a record */
        const out = run ? whys.has(r) || vals.every(blank) : rs.size > 0;
        /* a row the run analysed: a missing id or holder was only a label there (a row is the unit); only a mark the run ignored is a disagreement */
        if (run && !out) { rs.delete('unassigned'); if (rs.has('excluded')) disagree.push(r); rs.clear(); }
        if (out && !rs.size) rs.add([...w].some(x => x === 'left_out' || x === 'died') ? 'excluded' : 'blank');
        if (out) { rs.forEach(x => u.reasons.add(x)); u.omitted++; } else u.analysed++;
        u.cond.push({ c: gcol >= 0 ? (blank(cell(gcol, r)) ? '' : norm(cell(gcol, r))) : null, out, why: out ? pick(rs) : null, r });
      }
    }
    let list = order.map(k => units.get(k));
    /* a unit is analysed when any of its rows was used (a cage with one larva left); a test that needs every reading (paired, repeated) has
       already left all the rows of an incomplete unit out. The count is held to the run's own */
    const engineN = run && run.unit && Number.isInteger(run.unit.n) ? run.unit.n : null;
    let status = u => u.analysed > 0;
    if (engineN !== null && list.filter(status).length !== engineN && list.filter(u => u.omitted === 0).length === engineN) status = u => u.omitted === 0;
    const analysedUnits = list.filter(status), omittedUnits = list.filter(u => !status(u));
    for (const u of omittedUnits) if (!u.reasons.size) u.reasons.add('incomplete');
    const omitted = { total: omittedUnits.length, excluded: 0, unassigned: 0, incomplete: 0, blank: 0 };
    for (const u of omittedUnits) omitted[pick(u.reasons)]++;
    /* within units (a unit read under several conditions: paired, repeated): the groups are the conditions */
    const within = wide ? !!S.paired : gcol >= 0 && list.some(u => new Set(u.cond.map(q => q.c).filter(Boolean)).size > 1);
    const gnames = [];
    const per = new Map(), pg = n => { if (!per.has(n)) { per.set(n, { name: n, entered: 0, analysed: 0, missing: 0, excluded: 0, unassigned: 0 }); gnames.push(n); } return per.get(n); };
    if (within && wide) {
      for (const j of M) { const g = pg(name(j)); for (const u of list) { g.entered++; const r = u.rows[0], m = markAt(r, j); if (status(u)) g.analysed++; else if (m) g.excluded++; else if (blank(cell(j, r))) g.missing++; else if (u.reasons.has('excluded')) g.excluded++; } }
    } else if (within) {
      for (const u of list) for (const q of u.cond) { if (!q.c) continue; const g = pg(q.c); g.entered++; if (status(u)) g.analysed++; else if (q.why === 'excluded') g.excluded++; else if (q.why === 'unassigned') g.unassigned++; else g.missing++; }
    } else {
      for (const u of list) { if (!u.group) continue; const g = pg(u.group); g.entered++; if (status(u)) g.analysed++; else { const w = pick(u.reasons); if (w === 'excluded') g.excluded++; else if (w === 'unassigned') g.unassigned++; else g.missing++; } }
    }
    const inp = run ? run.input : null;
    const tested = Array.isArray(inp) ? inp.map(g => g && g.name).filter(x => x != null).map(String)
      : isRec(inp) && Array.isArray(inp.groups) && inp.groups.every(g => isRec(g) && g.name != null) ? inp.groups.map(g => String(g.name))
      : isRec(inp) && inp.name != null && Array.isArray(inp.values) ? [String(inp.name)] : gnames.filter(n => per.get(n).analysed > 0);
    const several = ucol >= 0 && list.some(u => u.rows.length > 1) && !within;
    const unitId = u => u.id;
    return {
      version: 1, measure: M.map(name), level: wide && !S.paired ? 'cell' : ucol >= 0 ? 'unit' : 'row', within,
      entered: list.length, analysed: analysedUnits.length, omitted,
      perGroup: gnames.map(n => per.get(n)), testedGroups: tested,
      omittedGroups: gnames.filter(n => per.get(n).entered > 0 && !tested.includes(n)).map(n => ({ name: n, entered: per.get(n).entered })),
      omittedUnits: omittedUnits.map(u => ({ id: unitId(u), group: within ? '' : u.group, rows: u.rows.slice(), reason: pick(u.reasons), reasons: LEDGER_PRIORITY.filter(x => u.reasons.has(x)), text: u.text, on: [...u.on].map(name) })),
      subunits: several ? {
        entered: list.reduce((a, u) => a + u.rows.length, 0),
        analysed: list.reduce((a, u) => a + u.analysed, 0),
        omitted: list.reduce((a, u) => a + u.omitted, 0),
        excluded: list.reduce((a, u) => a + u.cond.filter(q => q.out && q.why === 'excluded').length, 0),
        reasons: [...new Set(list.filter(u => u.analysed > 0 && u.omitted > 0 && u.text).map(u => u.text))],
      } : null,
      consistent: (engineN === null || engineN === analysedUnits.length) && !disagree.length, engineN, disagree,
    };
  }

  /* ---- job stats-g5-s3 (10 Dec 2026): rows 5.9, 5.11, 5.15, 5.16, 5.17, 5.19 and 5.21 of docs/STATS-PROGRESS.md ----
     Groups (families/meanscompare.js): Williams' and Shirley-Williams trend tests, analysis of means (ANOM) of values or of yes-or-no answers,
     Hsu's comparisons with the best and the compact letter display read groups as the tests of three or more groups do (groupsFamily: one value
     per unit, a unit's rows averaged first, rule 3). What must be set before the data (the direction of the trend, whether larger or smaller is
     best) is never read from the data: it is the sealed plan's when the seal is checked and was made before the data (o.g5s3Seal, from the
     family's buildOptions), else the one chosen on the "You chose" page (ch), else no run (the page asks for it); the run says which (unit.g5s3).
     A family of P values (families/pfamily.js): co-primary endpoints, the graphical procedure and gatekeeping, one row per hypothesis, its P in the
     column marked as the measurement; the graph's weights and transitions and the gatekeeping kind are read only from a sealed plan made before
     the data (as the false discovery rate mark of job stats-g5-s1). Multiple t tests (families/multit.js): every measurement column is one test of
     the same two groups. */
  const G5S3_GROUPS = ['williams_trend', 'shirley_williams', 'anom', 'anom_proportions', 'hsu_mcb', 'compact_letters'];
  const G5S3_P = ['co_primary', 'graphical_procedure', 'gatekeeping'];
  const G5S3_OWN = G5S3_P.concat(['multiple_t_tests']);
  Object.assign(DOORS, Object.fromEntries(G5S3_GROUPS.map(id => [id, { k: 3, unit: false }])));
  const G5S3_WORDS = { trendDirection: ['increase', 'decrease'], bestIs: ['largest', 'smallest'], gateKind: ['serial', 'parallel'] };
  /* a choice set before the data: the sealed plan's (checked), else the page's; { value, from: 'sealed' | 'chosen' } or { value: null } */
  /* while the seal is still being checked against its fingerprint nothing is taken from the page: { value: null, unchecked: true } (decision 15) */
  function g5s3Before(o, ch, key) {
    const ok = v => typeof v === 'string' && G5S3_WORDS[key].includes(v), s = isRec(o.g5s3Seal) ? o.g5s3Seal : null;
    if (s && s.issue === 'unchecked') return { value: null, unchecked: true };
    if (s && s.ok === true && isRec(s.choice) && ok(s.choice[key])) return { value: s.choice[key], from: 'sealed' };
    return ok(ch[key]) ? { value: ch[key], from: 'chosen' } : { value: null };
  }
  /* why a sealed plan cannot give what must be set before the data: null when it can */
  function g5s3SealWhy(o) {
    const s = isRec(o.g5s3Seal) ? o.g5s3Seal : null;
    if (!s || s.sealed !== true) return 'g5s3_not_sealed';
    if (s.issue === 'fingerprint') return 'g5s3_seal_mismatch';
    if (s.issue === 'after_data') return 'g5s3_sealed_after_data';
    if (s.issue === 'unchecked') return 'g5s3_seal_unchecked';
    return s.ok === true && isRec(s.choice) ? null : 'g5s3_not_sealed';
  }
  function g5s3Groups(cols, L, ch, o, where, eng) {
    const id = String(ch.id), run = groupsFamily(cols, L, ch, o, where, eng);
    if (!run || run.ok !== true) return run;
    const opt = {}, set = {}, a = typeof o.alpha === 'number' && o.alpha > 0 && o.alpha < 0.5 ? o.alpha : 0.05;
    /* the plan's level, which the family turns into each engine's own option (families/meanscompare.js runs) */
    if (typeof o.alpha === 'number' && o.alpha > 0 && o.alpha < 0.5) opt.alpha = o.alpha;
    /* a direction from a plan sealed before the data keeps the one-sided level; one chosen on the page, after the data could be seen, is tested
       at half the level (Hsu: intervals at 1 - alpha/2), the same as a two-sided test (two reviewers, STATS-DECISIONS 10 Dec 2026; decision 15) */
    /* a sealed plan that could not be confirmed (or was sealed after the data) is said in the result, never passed over in silence (polish round) */
    const sealIssue = isRec(o.g5s3Seal) && o.g5s3Seal.sealed === true && (o.g5s3Seal.issue === 'fingerprint' || o.g5s3Seal.issue === 'after_data') ? o.g5s3Seal.issue : '';
    const before = key => { const d = g5s3Before(o, ch, key); if (d.value && d.from === 'chosen') { opt.alpha = a / 2; set.alphaUsed = a / 2; if (sealIssue) set.seal = sealIssue; } else if (d.value) set.alphaUsed = a; return d; };
    if (id === 'williams_trend' || id === 'shirley_williams') {
      const d = before('trendDirection'); if (d.unchecked) return refuse('g5s3_seal_unchecked'); if (!d.value) return refuse('trend_direction_missing');
      /* the engine's one-sided level runs from 0.001 to 0.2: a level outside it is refused, never quietly changed (polish round) */
      if (!(set.alphaUsed >= 0.001 && set.alphaUsed <= 0.2)) return refuse('trend_level_outside');
      opt.direction = d.value; set.trendDirection = d.from;
    }
    /* the analysis of means works its lines out down to alpha 0.0001 (engine anom.mjs work cap) */
    if ((id === 'anom' || id === 'anom_proportions') && a < 1e-4) return refuse('anom_level_too_small');
    if (id === 'hsu_mcb') { const d = before('bestIs'); if (d.unchecked) return refuse('g5s3_seal_unchecked'); if (!d.value) return refuse('best_missing'); opt.best = d.value; set.bestIs = d.from; }
    /* the yes-or-no ANOM: each unit's value 0 or 1 (a unit's rows averaged first would give shares, which this test does not take) */
    if (id === 'anom_proportions' && run.input.some(g => g.values.some(v => v !== 0 && v !== 1))) return refuse('values_not_0_or_1');
    run.options = Object.assign({}, run.options, opt);
    run.unit = Object.assign({}, run.unit, { g5s3: set });
    return run;
  }
  /* a list of numbers typed on the "You chose page": "0.5, 0.5, 0" or "1/3 1/3 1/3"; null when any is not a number from 0 to 1 */
  const G5S3_NUM = /^\s*(\d+\.?\d*|\.\d+)(\s*\/\s*(\d+\.?\d*|\.\d+))?\s*$/;
  function g5s3Numbers(s) {
    if (typeof s !== 'string' || s.length > 20000) return null;
    const parts = s.split(/[\s,]+/).filter(Boolean), out = [];
    for (const t of parts) {
      const m = G5S3_NUM.exec(t.replace(/\s+/g, '')); if (!m) return null;
      const v = m[3] !== undefined ? Number(m[1]) / Number(m[3]) : Number(m[1]);
      if (!Number.isFinite(v) || v < 0 || v > 1) return null;
      out.push(v);
    }
    return out;
  }
  /* the graph typed before the data: weights one per hypothesis in the order of the rows; transitions one line per hypothesis (rows split by ";" or a
     new line), each the share of its alpha passed to every hypothesis in turn. { weights, transitions } or { reason } */
  function g5s3Graph(wText, tText, m) {
    const w = g5s3Numbers(wText); if (!w || !w.length) return { reason: 'graph_weights_not_numbers' };
    if (w.length > 200) return { reason: 'graph_too_large' };
    const lines = typeof tText === 'string' && tText.length <= 20000 ? tText.split(/[;\n]+/).map(x => x.trim()).filter(Boolean) : null;
    if (!lines) return { reason: 'graph_transitions_not_numbers' };
    const G = lines.map(g5s3Numbers);
    if (G.some(r => !r)) return { reason: 'graph_transitions_not_numbers' };
    if (G.length !== w.length || G.some(r => r.length !== w.length)) return { reason: 'graph_transitions_not_square', detail: { m: w.length } };
    if (Number.isInteger(m) && w.length !== m) return { reason: 'graph_size_differs', detail: { m, w: w.length } };
    return { weights: w, transitions: G };
  }
  const G5S3_PNUM = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  function g5s3PRun(cols, L, ch, o, where) {
    const id = String(ch.id), X = sheetOf(cols, L, where), y = where.measure, gate = id === 'gatekeeping';
    if (where.wide) return refuse('pv_group_column', { detail: { column: X.name(y) } });
    if (!gate && where.group >= 0) return refuse('pv_group_column', { detail: { column: X.name(where.group) } });
    if (gate && where.group < 0) return refuse('gate_family_column_missing');
    const recs = [], nameAt = r => (where.id >= 0 && !blank(X.cell(where.id, r)) ? norm(X.cell(where.id, r)) : '');
    for (let r = 0; r < X.rows; r++) {
      const raw = X.cell(y, r), t = blank(raw) ? '' : norm(raw), name = nameAt(r), fam = gate && !blank(X.cell(where.group, r)) ? norm(X.cell(where.group, r)) : '';
      if (!t && !name && !fam) continue;
      /* every hypothesis the plan named is tested: a row with no P value (or left out) cannot be passed over, so nothing is run */
      if (X.marked(r, y) || !t || MISSING_PV.test(t)) return refuse('pv_missing', { detail: { row: r, name }, rows: [r] });
      if (typeof raw !== 'number' && !G5S3_PNUM.test(t)) return refuse('pv_not_number', { detail: { value: t, name }, rows: [r] });
      const v = typeof raw === 'number' ? raw : Number(t);
      if (!Number.isFinite(v) || v < 0 || v > 1) return refuse('pv_outside_0_1', { detail: { value: t, name }, rows: [r] });
      if (gate && !fam) return refuse('gate_family_missing', { detail: { row: r, name }, rows: [r] });
      recs.push({ r, name, p: v, fam });
    }
    if (recs.length < 2) return refuse('pv_too_few', { detail: { tests: recs.length } });
    const alpha = typeof o.alpha === 'number' && o.alpha > 0 && o.alpha < 0.5 ? o.alpha : 0.05, unit = { level: 'one', column: null, n: recs.length, rows: recs.length,
      family: { names: recs.map(q => q.name), rows: recs.map(q => q.r) } }, cs = { group: gate ? where.group : -1, measure: y, id: where.id, unit: -1 };
    if (id === 'co_primary') return done(X, X.run(id, { p: recs.map(q => q.p) }, { alpha }, unit, cs));
    const why = g5s3SealWhy(o); if (why) return refuse(why);
    const sc = o.g5s3Seal.choice;
    if (id === 'graphical_procedure') {
      if (typeof sc.graphWeights !== 'string' || typeof sc.graphTransitions !== 'string') return refuse('graph_sealed_without');
      const g = g5s3Graph(sc.graphWeights, sc.graphTransitions, recs.length);
      if (g.reason) return refuse(g.reason, g.detail ? { detail: g.detail } : {});
      unit.g5s3 = { graph: 'sealed' };
      return done(X, X.run(id, { p: recs.map(q => q.p), weights: g.weights, transitions: g.transitions }, { alpha }, unit, cs));
    }
    const kind = g5s3Before(o, {}, 'gateKind'); if (!kind.value) return refuse('gate_sealed_without');
    /* the families in the order of their first row, top to bottom, as the plan lists them */
    const order = []; for (const q of recs) if (!order.includes(q.fam)) order.push(q.fam);
    if (order.length < 2) return refuse('gate_one_family');
    if (recs.some((q, i) => i > 0 && q.fam !== recs[i - 1].fam && order.indexOf(q.fam) < order.indexOf(recs[i - 1].fam))) return refuse('gate_family_rows_apart');
    unit.family.groups = recs.map(q => q.fam); unit.family.order = order; unit.g5s3 = { gateKind: 'sealed' };
    return done(X, X.run(id, { families: order.map(f => recs.filter(q => q.fam === f).map(q => q.p)) }, { alpha, kind: kind.value }, unit, cs));
  }
  /* Multiple t tests: a group column with exactly two groups, every measurement column one test (its name the row's name). A unit in a shared
     holder (a holder column labelled) counts once: the holder's values averaged, per column, so n is the holders (rule 3). A row left out or a
     blank cell is left out of that column's test only, and counted. Second group minus first, in the sheet's order of the groups (o.order). */
  function g5s3TRun(cols, L, ch, o, where) {
    const X = sheetOf(cols, L, where), js = where.measures || [];
    if (where.wide || where.group < 0) return refuse('multit_two_groups_needed');
    if (js.length < 2) return refuse('multit_one_column', { detail: { columns: js.length } });
    const g = where.group, h = where.holder, cell = (j, r) => X.cell(j, r);
    const seen = []; for (let r = 0; r < X.rows; r++) { const v = cell(g, r); if (!blank(v) && !seen.includes(norm(v))) seen.push(norm(v)); }
    if (seen.length !== 2) return refuse('multit_two_groups_needed', { detail: { groups: seen.length } });
    const ord = Array.isArray(o.order) && o.order.length === 2 && o.order.every(x => seen.includes(norm(x))) ? o.order.map(norm) : seen;
    const holderOf = new Map(), rowsOut = [], readRows = new Set();   /* rows with a group and at least one value read (families/multit.js gather shows the same) */
    for (const j of js) {
      const sets = ord.map(() => new Map());   /* unit key -> values */
      for (let r = 0; r < X.rows; r++) {
        const gv = cell(g, r); if (blank(gv)) continue;
        const gi = ord.indexOf(norm(gv)), v = cell(j, r);
        if (X.marked(r, j)) { X.leave('left_out', r); continue; }
        if (blank(v) || (typeof v === 'string' && MISSING_TEXT.test(v.trim()))) { X.leave('blank', r); continue; }
        const x = typeof v === 'number' ? v : G5S3_PNUM.test(String(v)) ? Number(v) : NaN;
        if (!Number.isFinite(x)) return X.bad('values_not_numbers', j, r, v);
        const key = h >= 0 && !blank(cell(h, r)) ? 'h:' + norm(cell(h, r)) : 'r:' + r;
        if (h >= 0 && key.startsWith('h:')) { if (holderOf.has(key) && holderOf.get(key) !== gi) return refuse('holder_in_two_groups', { detail: { holder: norm(cell(h, r)) }, rows: [r] }); holderOf.set(key, gi); }
        const m = sets[gi]; if (!m.has(key)) m.set(key, []); m.get(key).push(x); readRows.add(r);
      }
      const means = sets.map(m => [...m.values()].map(a => a.reduce((s, x) => s + x, 0) / a.length));
      rowsOut.push({ name: X.name(j), group1: means[0], group2: means[1] });
    }
    const alpha = typeof o.alpha === 'number' && o.alpha > 0 && o.alpha < 0.5 ? o.alpha : 0.05, held = h >= 0 && [...holderOf.keys()].length > 0;
    const unit = { level: held ? 'holder' : 'one', column: held ? X.name(h) : null, n: Math.max(0, ...rowsOut.map(q => q.group1.length + q.group2.length)), rows: readRows.size, multit: { groups: ord, columns: rowsOut.map(q => q.name) } };
    return done(X, X.run('multiple_t_tests', { rows: rowsOut }, { test: 'welch', adjust: 'holm', alpha }, unit, { group: g, measure: js[0], id: where.id, unit: h }));
  }
  /* ---- end of job stats-g5-s3 ---- */

  /* ---- paired, repeated, in turn (SPEC section 4, second row): one list per condition, place i the same unit in every list ---- */
  function pairedFamily(cols, L, ch, o, where, eng) {
    const id = String(ch.id), X = sheetOf(cols, L, where), S = X.S, y = where.measure;
    const share = ch.summary === 'share' && SHARE_A.includes(id), asYN = YN_DOORS.includes(id) || share, inTurn = TURN2.includes(id) || id === 'crossover3';
    /* groups of different units, each measured at every date (mixedanova): the dates are the conditions, the thing given or the kind the groups */
    const mixed = id === 'mixedanova';
    const parse = (v, j, r) => { const x = asYN ? yn(v) : scoreNum(L.cols[j], v); return (asYN ? x === undefined : Number.isNaN(x)) ? X.bad(asYN ? 'values_not_yes_or_no' : wordsOf(L.cols[j]) ? 'value_not_a_level' : 'values_not_numbers', j, r, v) : x; };
    let conds, table = [], level = 'one', ucol = -1, readings = 0, averaged = false, ccol = -1;
    if (S.layout === 'wide' && S.paired) {
      /* the columns are the conditions, a row is one unit; a unit blank in any condition is left out and counted */
      if (inTurn || mixed) return refuse('label_missing', { detail: 'date' });
      const js = where.measures, side = sideBySide(cols, L, js, X.name, true); if (side) return side;
      const U = unitOf(L, where, ch, X.notes, X.warnings); if (U.ok === false) return U;
      conds = js.map(X.name); level = U.level; ucol = U.ucol;
      const held = [];
      /* an id used by two rows of a side-by-side sheet: each row is still a unit of its own, and the page says which ids repeat */
      if (where.id >= 0) { const n = new Map(); for (let r = 0; r < X.rows; r++) { const v = X.cell(where.id, r); if (!blank(v)) n.set(norm(v), (n.get(norm(v)) || 0) + 1); }
        const dups = [...n].filter(([, c]) => c > 1).map(([id, count]) => ({ id, count })); if (dups.length) X.notes.push({ code: 'duplicate_ids', value: dups }); }
      for (let r = 0; r < X.rows; r++) {
        const cells = js.map(j => X.cell(j, r));
        /* a row with no value at all is padding only when its id or holder is blank too; with an id it is a unit whose values are all missing: left out and counted */
        const named = [where.id, ucol].some(j => j >= 0 && !blank(X.cell(j, r)));
        if (cells.every(blank) && !named) continue;
        const m = js.map(j => X.marked(r, j)).find(Boolean);
        if (m) { X.leave(m.why ? String(m.why) : 'left_out', r); continue; }
        if (cells.every(v => blank(v) || (asYN && yn(v) === null))) { X.leave(X.blankWhy(r, js[0]), r); continue; }
        if (cells.some(v => blank(v) || (asYN && yn(v) === null))) { X.leave('incomplete', r); continue; }
        if (level !== 'one' && blank(X.cell(ucol, r))) { X.leave('no_holder', r); continue; }
        const xs = [];
        for (let i = 0; i < js.length; i++) { const x = parse(cells[i], js[i], r); if (x !== null && typeof x === 'object') return x; xs.push(x); }
        table.push({ xs }); readings += js.length;
        if (level !== 'one') held.push(norm(X.cell(ucol, r)));
      }
      /* a share of yes per holder with each holder on one row (one reading a condition): the share check runs here too, never the 0 or 1 as a share */
      if (share && !(level !== 'one' && new Set(held).size < held.length)) {
        const no = shareCheck(conds.flatMap((c, i) => cellsBy(table.map((t, r) => ({ t, h: level !== 'one' ? held[r] : String(r + 1) })), q => q.h, q => q.h, () => c, q => q.t.xs[i]))); if (no) return no; }
      /* the thing given reached the whole holder (or what stands above it): one value per holder under each condition, the engine's unit means */
      if (level !== 'one' && new Set(held).size < held.length) {
        const k = caseClash(held); if (k) return refuse('names_differ_only_in_case', { detail: { what: 'holder', names: k } });
        if (asYN && !share) return refuse('unit_summary_not_in_engine', { instead: 'clustered', detail: { outcome: 'binary' } });
        if (share) { const no = shareCheck(conds.flatMap((c, i) => cellsBy(table.map((t, r) => ({ t, h: held[r] })), q => q.h, q => q.h, () => c, q => q.t.xs[i])));
          if (no) return no; X.notes.push({ code: 'values_are_holder_shares' }); }
        const m = unitMeans(eng, held, U.average, conds.map((c, i) => ({ values: table.map(t => t.xs[i]), how: 'mean' }))); if (!m.ok) return m;
        table = m.labels.map((u, i) => ({ xs: conds.map((c, k2) => m.cols[k2][i]) }));
        averaged = true; X.warnings.push(AVERAGED);
      }
    } else {
      const U = unitOf(L, where, ch, X.notes, X.warnings); if (U.ok === false) return U;
      level = U.level; ucol = U.ucol;
      if (ucol < 0) return refuse('label_missing', { detail: 'id' });
      /* the conditions: what was given when each had them in turn; else the dates of a repeated measure, else what was given */
      ccol = inTurn ? where.group : where.date >= 0 ? where.date : where.group;
      if (ccol < 0) return refuse('label_missing', { detail: inTurn ? 'given' : 'given_or_date' });
      if ((inTurn || mixed) && where.date < 0) return refuse('label_missing', { detail: 'date' });
      if (mixed && where.group < 0) return refuse('label_missing', { detail: 'given' });
      const between = !inTurn && ccol === where.date ? where.group : -1;
      let recs = []; const blankUnits = new Set();
      for (let r = 0; r < X.rows; r++) {
        const u = X.cell(ucol, r), c = X.cell(ccol, r), v = X.cell(y, r), b = between >= 0 ? X.cell(between, r) : 'x';
        if (blank(u) && blank(c) && blank(v)) continue;
        const m = X.marked(r, y);
        if (m) { X.leave(m.why ? String(m.why) : 'left_out', r); continue; }
        if (blank(c) || blank(b)) { X.leave('no_group', r); continue; }
        if (blank(u)) { X.leave(ucol === where.id ? 'no_id' : 'no_holder', r); continue; }
        if (blank(v) || (asYN && yn(v) === null)) { const why = X.blankWhy(r, y); X.leave(why, r); if (why === 'blank') blankUnits.add(norm(u)); continue; }
        const x = parse(v, y, r); if (x !== null && typeof x === 'object') return x;
        recs.push({ r: [r], u: norm(u), c: norm(c), b: between >= 0 ? norm(b) : null, x, d: inTurn ? when(X.cell(where.date, r)) : NaN });
      }
      for (const [what, names] of [[ucol === where.id ? 'id' : 'holder', recs.map(q => q.u)], ['condition', recs.map(q => q.c)]]) { const k = caseClash(names); if (k) return refuse('names_differ_only_in_case', { detail: { what, names: k } }); }
      /* rule 1a: a unit's label is read within its group when the same label is used in two groups */
      if (between >= 0) {
        const seen = new Map(); let reused = false;
        for (const q of recs) { if (seen.has(q.u) && seen.get(q.u) !== q.b) reused = true; seen.set(q.u, q.b); }
        if (reused) { recs.forEach(q => { q.u = q.u + ' (' + q.b + ')'; }); X.notes.push({ code: 'holder_labels_read_within_groups' }); }
      }
      readings = recs.length;
      /* several readings of one unit under one condition: the engine's unit means, keyed by unit plus condition (rule 1a) */
      const key = q => q.u + '\u0001' + q.c, first = new Map();
      for (const q of recs) { if (!first.has(key(q))) first.set(key(q), []); first.get(key(q)).push(q); }
      if (share && first.size === recs.length) { const no = shareCheck(cellsBy(recs, key, q => q.u, q => q.c, q => q.x)); if (no) return no; }
      if (first.size < recs.length) {
        if (asYN && !share) return refuse('unit_summary_not_in_engine', { instead: 'clustered', detail: { outcome: 'binary' } });
        if (share) { const no = shareCheck(cellsBy(recs, key, q => q.u, q => q.c, q => q.x)); if (no) return no; X.notes.push({ code: 'values_are_holder_shares' }); }
        const m = unitMeans(eng, recs.map(key), U.average, [{ values: recs.map(q => q.x), how: 'mean' }]); if (!m.ok) return m;
        recs = m.labels.map((k, i) => { const qs = first.get(k); return { r: qs.flatMap(q => q.r), u: qs[0].u, c: qs[0].c, b: qs[0].b, x: m.cols[0][i], d: Math.min(...qs.map(q => q.d)) }; });
        averaged = true; X.warnings.push(AVERAGED);
      }
      conds = [...new Set(recs.map(q => q.c))];
      if (!inTurn && ccol === where.date && conds.every(c => Number.isFinite(when(c)))) conds.sort((a, b) => when(a) - when(b));
      const units = new Map();
      for (const q of recs) { if (!units.has(q.u)) units.set(q.u, new Map()); units.get(q.u).set(q.c, q); }
      for (const u of blankUnits) if (!units.has(u)) X.gone.add(u);   /* a unit with no reading left at all */
      for (const m of units.values()) {
        const qs = conds.map(c => m.get(c)), all = [...m.values()];
        if (qs.some(q => q === undefined)) { all.forEach(q => q.r.forEach(r => X.leave('incomplete', r))); X.gone.add(all[0].u); readings -= all.reduce((n, q) => n + q.r.length, 0); continue; }
        let order = null;
        if (inTurn) {
          /* which condition came first, second, ...: from the dates of the unit's own readings */
          const ds = qs.map(q => q.d);
          if (ds.some(d => !Number.isFinite(d)) || new Set(ds).size !== ds.length) { all.forEach(q => q.r.forEach(r => X.leave('no_date', r))); readings -= all.reduce((n, q) => n + q.r.length, 0); continue; }
          order = conds.map((c, i) => i).sort((a, b) => ds[a] - ds[b]);
        }
        table.push({ xs: qs.map(q => q.x), order, u: qs[0].u, b: qs[0].b });
      }
    }
    if (mixed) {
      /* the engine's columns, one row per reading of a unit measured at every date; rule 6 (the plan's order) is of the groups */
      let names = [...new Set(table.map(t => t.b))];
      const clash = caseClash(names); if (clash) return refuse('names_differ_only_in_case', { detail: { what: 'group', names: clash } });
      if (o.order !== undefined && o.order !== null) {
        const want = Array.isArray(o.order) ? o.order.map(x => (blank(x) ? '' : norm(x))) : null;
        if (!want || want.length !== names.length || new Set(want).size !== want.length || !want.every(n => names.includes(n))) return refuse('order_not_the_groups', { detail: { groups: names } });
        names = want;
      }
      if (o.control !== undefined && o.control !== null && o.control !== '') return refuse('control_not_a_group', { detail: { control: String(o.control) } });
      if (Number.isInteger(S.times) && S.times !== conds.length) return refuse('times_do_not_match', { detail: { said: S.times, found: conds.length } });
      for (const g of names) { const units = table.filter(t => t.b === g).length; if (units < 2) return refuse('fewer_than_2_units_per_group', { detail: { group: g, units, level } }); }
      const long = f => table.flatMap(t => conds.map((c, i) => f(t, c, i)));
      if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
      const unit = { level, column: X.name(ucol), n: table.length, rows: readings };
      if (averaged) unit.averaged = true;
      return done(X, X.run(id, { response: long((t, c, i) => t.xs[i]), group: long(t => t.b), occasion: long((t, c) => c), unit: long(t => t.u) },
        { order: names, occasions: conds }, unit, { group: where.group, measure: y, id: where.id, unit: ucol, date: where.date, names: [X.name(where.group), X.name(where.date)] }));
    }
    if (o.order !== undefined && o.order !== null) {
      const want = Array.isArray(o.order) ? o.order.map(x => (blank(x) ? '' : norm(x))) : null;
      if (!want || want.length !== conds.length || new Set(want).size !== want.length || !want.every(n => conds.includes(n))) return refuse('order_not_the_groups', { detail: { groups: conds } });
      const at = want.map(n => conds.indexOf(n));
      table.forEach(t => { t.xs = at.map(i => t.xs[i]); if (t.order) t.order = t.order.map(i => at.indexOf(i)); });
      conds = want;
    }
    /* average bioequivalence (job stats-g4-s1): the reference picked on the "You chose" page is group 1, so the ratio is test over reference */
    if (id === 'average_bioequivalence' && typeof ch.equivReference === 'string' && conds.length === 2 && conds.indexOf(norm(ch.equivReference)) === 1) {
      table.forEach(t => { t.xs = [t.xs[1], t.xs[0]]; if (t.order) t.order = t.order.map(i => 1 - i); });
      conds = [conds[1], conds[0]];
    }
    if (Number.isInteger(S.times) && S.times !== conds.length) return refuse('times_do_not_match', { detail: { said: S.times, found: conds.length } });
    const options = {};
    if (TURN2.includes(id)) {
      if (conds.length !== 2) return refuse('labels_and_choice_disagree', { detail: { missing: 'two_conditions', found: conds.length, needed: 2 } });
      options.first = table.map(t => t.order[0]);
    }
    if (id === 'crossover3') options.order = table.map(t => t.order);
    if (o.control !== undefined && o.control !== null && o.control !== '') {
      const at = conds.indexOf(norm(o.control));
      if (!['friedman', 'rmanova', 'logrmanova'].includes(id) || at < 0) return refuse('control_not_a_group', { detail: { control: String(o.control) } });
      options.control = at;
    }
    if (o.sesoi !== undefined && o.sesoi !== null) options.sesoi = o.sesoi;
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const unit = { level, column: ucol >= 0 ? X.name(ucol) : null, n: table.length, rows: readings };
    if (averaged) unit.averaged = true;
    return done(X, X.run(id, conds.map((c, i) => ({ name: c, values: table.map(t => t.xs[i]) })), options, unit, { group: ccol, measure: S.layout === 'wide' && S.paired ? -1 : y, id: where.id, unit: ucol }));
  }
  /* times to an event with each one given every condition in turn: one row per one and period (README row 48) */
  function turnTimes(cols, L, ch, o, where) {
    const X = sheetOf(cols, L, where), y = where.measure;
    for (const [what, j] of [['id', where.id], ['given', where.group], ['date', where.date], ['event', where.event]]) if (j < 0) return refuse('label_missing', { detail: what });
    const U = unitOf(L, where, ch, X.notes, X.warnings); if (U.ok === false) return U;
    /* a labelled holder that the thing given reached is the cluster, whatever the choice says; so is the holder the choice names */
    const held = U.level !== 'one', cluster = held || !!ch.cluster, hcol = held ? U.ucol : where.holder;
    if (cluster && hcol < 0) return refuse('label_missing', { detail: 'holder' });
    if (cluster && !held) { const w = X.warnings.indexOf('holders_shared_not_modelled'); if (w >= 0) X.warnings.splice(w, 1); }   // the holder is in the model as the cluster
    const recs = [];
    for (let r = 0; r < X.rows; r++) {
      const u = X.cell(where.id, r), c = X.cell(where.group, r), t = X.cell(y, r), e = X.cell(where.event, r), h = cluster ? X.cell(hcol, r) : 'x';
      if ([u, c, t, e].every(blank)) continue;
      const m = X.marked(r, y);
      if (m) { X.leave(m.why ? String(m.why) : 'left_out', r); continue; }
      if (blank(c)) { X.leave('no_group', r); continue; }
      if (blank(u)) { X.leave('no_id', r); continue; }
      if (blank(h)) { X.leave('no_holder', r); continue; }
      if (blank(e) || yn(e) === null) { X.leave(X.blankWhy(r, where.event), r); continue; }
      if (yn(e) === undefined) return X.bad('values_not_yes_or_no', where.event, r, e);
      if (blank(t)) return refuse('blank_time', { detail: { column: X.name(y) }, rows: [r] });   // a missing time is not censoring
      if (Number.isNaN(num(t))) return X.bad('values_not_numbers', y, r, t);
      const d = when(X.cell(where.date, r));
      if (!Number.isFinite(d)) { X.leave('no_date', r); continue; }
      recs.push({ u: norm(u), c: norm(c), h: norm(h), t: num(t), e: yn(e), d });
    }
    const conds = [...new Set(recs.map(q => q.c))];
    const order = Array.isArray(o.order) && o.order.length === conds.length && o.order.every(n => conds.includes(norm(n))) ? o.order.map(norm) : conds;
    /* the period: the place of the reading among the one's own dates */
    const dates = new Map();
    for (const q of recs) { if (!dates.has(q.u)) dates.set(q.u, []); dates.get(q.u).push(q.d); }
    for (const ds of dates.values()) ds.sort((a, b) => a - b);
    const known = cluster ? ch.recognisable !== false : true;
    const input = { time: recs.map(q => q.t), event: recs.map(q => q.e), condition: recs.map(q => q.c), period: recs.map(q => dates.get(q.u).indexOf(q.d) + 1) };
    if (known) input.subject = recs.map(q => q.u);
    if (cluster) input.holder = recs.map(q => q.h);
    const options = { order };
    if (cluster) options.subjectsRecognisable = known;
    const byHolder = held || (cluster && !known);
    const unit = { level: held ? U.level : byHolder ? 'holder' : 'one', column: X.name(byHolder ? hcol : where.id), n: new Set(recs.map(q => (byHolder ? q.h : q.u))).size, rows: recs.length };
    return done(X, X.run('crossovertime', input, options, unit, { group: where.group, measure: y, id: where.id, unit: byHolder ? hcol : where.id }));
  }

  /* ---- the doors that take named columns (factors, counts, survival): the rows read once ----
     spec: { design: [{ key, col }] (text; a blank leaves the row out), values: [{ key, col, kind }] (kind 'number',
     'yn', 'text' or 'time'; a blank is left out with its reason, a blank time refuses), given: the design key the
     holder's label is read within (rule 1a) }. -> { X, U, recs: [{ r, u, d, v }] } or a refusal */
  function readRows(cols, L, ch, where, spec) {
    const X = sheetOf(cols, L, where), U = unitOf(L, where, ch, X.notes, X.warnings); if (U.ok === false) return U;
    const all = spec.design.concat(spec.values), recs = [], first = spec.values.length ? spec.values[0].col : -1;
    for (let r = 0; r < X.rows; r++) {
      /* spec.idRows: a row with a unit's code and no answer is a unit with its answer missing, left out and counted (the exact binomial test) */
      if (all.every(c => blank(X.cell(c.col, r))) && !(spec.idRows && where.id >= 0 && !blank(X.cell(where.id, r)))) continue;
      const m = spec.values.map(c => X.marked(r, c.col)).find(Boolean) || (first < 0 ? X.marked(r, -1) : null);
      if (m) { X.leave(m.why ? String(m.why) : 'left_out', r); continue; }
      if (spec.design.some(c => blank(X.cell(c.col, r)))) { X.leave('no_group', r); continue; }
      if (where.id >= 0 && blank(X.cell(where.id, r))) { X.leave('no_id', r); continue; }
      if (U.ucol >= 0 && blank(X.cell(U.ucol, r))) { X.leave('no_holder', r); continue; }
      const v = {}; let gone = false;
      for (const c of spec.values) {
        const t = X.cell(c.col, r);
        if (blank(t) || (c.kind === 'yn' && yn(t) === null)) { if (c.kind === 'time') return refuse('blank_time', { detail: { column: X.name(c.col) }, rows: [r] }); X.leave(X.blankWhy(r, c.col), r); gone = true; break; }
        const x = c.kind === 'yn' ? yn(t) : c.kind === 'text' ? norm(t) : scoreNum(L.cols[c.col], t);
        if (c.kind === 'yn' ? x === undefined : c.kind !== 'text' && Number.isNaN(x)) return X.bad(c.kind === 'yn' ? 'values_not_yes_or_no' : wordsOf(L.cols[c.col]) ? 'value_not_a_level' : 'values_not_numbers', c.col, r, t);
        v[c.key] = x;
      }
      if (gone) continue;
      const d = {}; for (const c of spec.design) d[c.key] = norm(X.cell(c.col, r));
      recs.push({ r, u: U.ucol >= 0 ? norm(X.cell(U.ucol, r)) : null, d, v });
    }
    for (const c of spec.design) { const k = caseClash(recs.map(q => q.d[c.key])); if (k) return refuse('names_differ_only_in_case', { detail: { what: X.name(c.col), names: k } }); }
    if (U.ucol >= 0) { const k = caseClash(recs.map(q => q.u)); if (k) return refuse('names_differ_only_in_case', { detail: { what: U.ucol === where.id ? 'id' : 'holder', names: k } }); }
    /* rule 1a: the thing given reached the whole holder, so a holder's label is read within the value of the thing given */
    if (U.level !== 'one' && spec.given) {
      const seen = new Map(); let reused = false;
      for (const q of recs) { if (seen.has(q.u) && seen.get(q.u) !== q.d[spec.given]) reused = true; seen.set(q.u, q.d[spec.given]); }
      if (reused) { recs.forEach(q => { q.u = q.u + ' (' + q.d[spec.given] + ')'; }); X.notes.push({ code: 'holder_labels_read_within_groups' }); }
    }
    return { ok: true, X, U, recs, colOf: Object.fromEntries(spec.design.map(c => [c.key, X.name(c.col)])) };
  }
  const unitsIn = R => (R.U.ucol >= 0 ? new Set(R.recs.map(q => q.u)).size : R.recs.length);
  const severalRows = R => R.U.ucol >= 0 && unitsIn(R) < R.recs.length;
  const unitFact = (R, where, rows, averaged) => Object.assign({ level: R.U.level, column: R.U.ucol >= 0 ? R.X.name(R.U.ucol) : null, n: unitsIn(R), rows }, averaged ? { averaged: true } : {});
  /* rule 3 for a measured value: one row per unit from the engine's unit means, design columns the same within a unit.
     A holder at two levels refuses (holder_spans_several_levels), with the method that fits instead. -> recs or a refusal */
  function meanRows(R, eng, designKeys, valueKeys) {
    if (!severalRows(R)) return R.recs;
    const m = unitMeans(eng, R.recs.map(q => q.u), R.U.average, valueKeys.map(k => ({ values: R.recs.map(q => q.v[k]), how: 'mean' })).concat(designKeys.map(k => ({ values: R.recs.map(q => q.d[k]), how: 'same' }))));
    if (!m.ok) return m.reason === 'holder_spans_several_levels' ? Object.assign(m, { instead: 'split_plot_model', detail: { column: R.colOf[designKeys[m.column - valueKeys.length]] || designKeys[m.column - valueKeys.length] } }) : m;
    R.X.warnings.push(AVERAGED);
    return m.labels.map((u, i) => ({ u, v: Object.fromEntries(valueKeys.map((k, c) => [k, m.cols[c][i]])), d: Object.fromEntries(designKeys.map((k, c) => [k, m.cols[valueKeys.length + c][i]])) }));
  }

  /* ---- two or more factors (SPEC section 4, third row) ---- */
  const HOLDER_NO_AVERAGE = ['nbthreeway', 'logit3', 'logit2'];   // read `holder`, refuse several rows in one (threefactor.mjs)
  const NO_UNIT_NO_MEAN = ['nbtwoway', 'ordinal2', 'ordinal3'];   // read no unit, and a count or a score has no unit mean here
  function factorsFamily(cols, L, ch, o, where, eng) {
    let id = String(ch.id);
    const y = where.measure, at = where.at, log = /^log/.test(id);
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    const compared = at('given').concat(at('kind')).filter(j => L.cols[j].compare !== 'allow' && j !== where.group).sort((a, b) => a - b);
    const allowed = at('given').concat(at('kind')).filter(j => L.cols[j].compare === 'allow').concat(L.sheet.startRepeat ? [] : at('start'), at('source')).sort((a, b) => a - b);
    const cov = at('covariate').length ? at('covariate')[0] : -1;
    const single = id === 'ancova' || id === 'additive', nBy = single ? 0 : FACTOR3.includes(id) ? 2 : 1;
    if (compared.length < nBy) return refuse('labels_and_choice_disagree', { detail: { missing: 'column_to_compare', found: compared.length + 1, needed: nBy + 1 } });
    const bys = compared.slice(0, nBy), blocks = allowed.concat(compared.slice(nBy));
    /* the engine id the design needs (as the tester's mapping): a start value with two questions is ancova2; each sex its own spread is twowayvar */
    const base = id.replace(/^log/, '');
    if (base === 'twoway' && ch.start) id = (log ? 'log' : '') + 'ancova2';
    else if (base === 'twoway' && ch.sexSpread && ch.f2 === 'sex') id = (log ? 'log' : '') + 'twowayvar';
    const idb = id.replace(/^log/, '');
    const needsCov = idb === 'ancova2' || idb === 'ancova';
    if (needsCov && cov < 0) return refuse('label_missing', { detail: 'covariate' });
    /* logit2 takes each thing allowed for as a main effect (job dead-paths-3b, two science checks, 6 Dec 2026) */
    const blocksAsTerms = id === 'logit2';
    /* two-way ANOVA and two-way ANCOVA take one or more things allowed for, each a main effect only (job dead-paths-3b) */
    const manyBlocks = blocksAsTerms || idb === 'twoway' || idb === 'ancova2';
    if ((idb === 'ancova' || NO_UNIT_NO_MEAN.includes(id) || (HOLDER_NO_AVERAGE.includes(id) && !blocksAsTerms)) && blocks.length) return refuse('design_not_mapped', { detail: { what: 'allowing_for_something_with_this_test', id } });
    /* a share per holder is read from the chooser's id, before a start value or sex spread rewrites it; only two-way ANOVA takes it (review round 1) */
    const share = ch.summary === 'share' && SHARE_A.includes(String(ch.id));
    if (share && id !== 'twoway') return refuse('design_not_mapped', { detail: { what: 'share_with_this_test', id } });
    const kind = id === 'logit3' || id === 'logit2' || share ? 'yn' : (id === 'ordinal2' || id === 'ordinal3') && L.cols[y].order ? 'text' : 'number';
    const useCov = needsCov || (idb === 'additive' && cov >= 0);
    const design = [{ key: 'factor', col: where.group }].concat(bys.map((j, i) => ({ key: 'by' + (i + 1), col: j })), blocks.map((j, i) => ({ key: 'block' + (i + 1), col: j })));
    const R = readRows(cols, L, ch, where, { design, values: [{ key: 'y', col: y, kind }].concat(useCov ? [{ key: 'x', col: cov, kind: 'number' }] : []), given: 'factor' });
    if (R.ok === false) return R;
    const X = R.X, U = R.U, rows = R.recs.length;
    /* a share of yes per holder (route A): the holder's rows of 0 and 1, which the engine averages to the share (options.duplicates) */
    if (share) { if (U.ucol < 0) return refuse('label_missing', { detail: 'holder' });
      const no = shareCheck(cellsBy(R.recs, q => q.u, q => q.u, () => null, q => q.v.y)); if (no) return no; X.notes.push({ code: 'values_are_holder_shares' }); }
    /* N14c: a start day that holds one group only cannot be told from the group */
    for (const [i, j] of blocks.entries()) if (L.cols[j].role === 'start') {
      const seen = new Map(); R.recs.forEach(q => { if (!seen.has(q.d['block' + (i + 1)])) seen.set(q.d['block' + (i + 1)], new Set()); seen.get(q.d['block' + (i + 1)]).add(q.d.factor); });
      if ([...seen.values()].some(g => g.size < 2)) return refuse('start_day_holds_one_group', { detail: { column: X.name(j) } });
    }
    let blockKeys = blocks.map((j, i) => 'block' + (i + 1)), holderAsBlock = false;
    /* ones kept together but given things one by one: the holder as a block where the door takes one (open point 4) */
    const takesBlock = ['twoway', 'twowayvar', 'threeway', 'additive'].includes(idb);
    if (where.holder >= 0 && X.S.together !== false && X.S.reached === 'each' && takesBlock && (idb === 'additive' || !blockKeys.length)) {
      const hv = new Map(); let bad = false;
      R.recs.forEach(q => { const h = X.cell(where.holder, q.r); if (blank(h)) bad = true; else hv.set(q, norm(h)); });
      if (!bad) { R.recs.forEach(q => { q.d.holderBlock = hv.get(q); }); blockKeys = blockKeys.concat('holderBlock'); holderAsBlock = true;
        X.warnings.splice(X.warnings.indexOf('holders_shared_not_modelled'), 1); X.notes.push({ code: 'holders_shared_not_modelled' }); }
    }
    if (!['additive'].includes(idb) && !manyBlocks && blockKeys.length > 1) return refuse('design_not_mapped', { detail: { what: 'several_things_to_allow_for', id } });
    const names = [...new Set(R.recs.map(q => q.d.factor))];
    let control = names[0];
    if (Array.isArray(o.order) && o.order.length && names.includes(norm(o.order[0]))) control = norm(o.order[0]);
    if (o.control !== undefined && o.control !== null && o.control !== '') { if (!names.includes(norm(o.control))) return refuse('control_not_a_group', { detail: { control: String(o.control) } }); control = norm(o.control); }
    const readsUnit = idb === 'twoway' || HOLDER_NO_AVERAGE.includes(id), several = severalRows(R);
    let recs = R.recs, averaged = false;
    if (several && NO_UNIT_NO_MEAN.includes(id)) return refuse('unit_summary_not_in_engine', { instead: id === 'nbtwoway' ? 'gee' : 'clustered', detail: { id } });
    if (several && !readsUnit) {
      const m = meanRows(R, eng, design.map(c => c.key).concat(holderAsBlock ? ['holderBlock'] : []), useCov ? ['y', 'x'] : ['y']);
      if (!Array.isArray(m)) return m;
      recs = m; averaged = true;
    }
    const col = f => recs.map(f), input = {}, options = {};
    const withUnit = () => { if (readsUnit && U.ucol >= 0) { input.holder = col(q => q.u); if (idb === 'twoway' && U.average) { options.duplicates = 'average'; averaged = several; } } };
    const planCtl = (Array.isArray(o.order) && o.order.length) || (o.control !== undefined && o.control !== null && o.control !== '') ? { control } : {};
    if (idb === 'ancova2') { Object.assign(input, { y: col(q => q.v.y), group: col(q => q.d.factor), by: col(q => q.d.by1), x: col(q => q.v.x) }); Object.assign(options, { response: 'y', group: 'group', by: 'by', covariate: 'x', control });
      if (blockKeys.length) { blockKeys.forEach(k => { input[k] = col(q => q.d[k]); }); options.blocks = blockKeys.slice(); } }
    /* ancova and additive: the plan's control, when the plan names one (the engine otherwise takes the alphabetically first group; found in job wire-three, 5 Dec 2026) */
    else if (idb === 'ancova') { Object.assign(input, { y: col(q => q.v.y), group: col(q => q.d.factor), start: col(q => q.v.x) }); Object.assign(options, { response: 'y', group: 'group', covariate: 'start' }, planCtl); }
    else if (idb === 'additive') {
      Object.assign(input, { y: col(q => q.v.y), group: col(q => q.d.factor) }); if (useCov) input.start = col(q => q.v.x);
      blockKeys.forEach(k => { input[k] = col(q => q.d[k]); });
      Object.assign(options, { response: 'y', group: 'group', blocks: blockKeys.slice() }, planCtl); if (useCov) options.start = 'start';
    } else {
      Object.assign(input, { response: col(q => q.v.y), factor: col(q => q.d.factor) });
      Object.assign(options, { response: 'response', factor: 'factor' });
      if (nBy === 1) { input.by = col(q => q.d.by1); options.by = 'by'; } else { input.B = col(q => q.d.by1); input.C = col(q => q.d.by2); options.by = ['B', 'C']; }
      options.control = control;
      if ((blocksAsTerms || blockKeys.length > 1) && blockKeys.length) { blockKeys.forEach(k => { input[k] = col(q => q.d[k]); }); options.block = blockKeys.slice(); }
      else if (blockKeys.length) { input.block = col(q => q.d[blockKeys[0]]); options.block = 'block'; }
      if (kind === 'text') options.levels = L.cols[y].order.slice();
      withUnit();
    }
    if (o.sesoi !== undefined && o.sesoi !== null) options.sesoi = o.sesoi;
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    /* holder means (job dead-paths-3a, 6 Dec 2026; two science checks): every holder's mean counts the same, so a warning when one holder
       gave more than twice as many readings as another */
    if (averaged) { const per = new Map(); R.recs.forEach(q => per.set(q.u, (per.get(q.u) || 0) + 1)); const c = [...per.values()]; if (Math.max(...c) > 2 * Math.min(...c)) X.warnings.push('holder_readings_differ'); }
    /* the one thing allowed for in a two-way ANOVA, by name, so the words name it (job dead-paths-3a) */
    const blockName = (idb === 'twoway' || idb === 'twowayvar') && blockKeys.length === 1 ? (holderAsBlock ? X.name(where.holder) : X.name(blocks[0])) : '';
    return Object.assign(done(X, X.run(id, input, options, unitFact(R, where, rows, averaged), { group: where.group, measure: y, id: where.id, unit: U.ucol, names: [where.group].concat(bys).map(j => X.name(j)), ...(blockName ? { block: blockName } : {}),
      /* the additive model's blocks by name, in the order of options.blocks (the holder last when it is one), and the start value's column (job wire-three) */
      ...(manyBlocks && blockKeys.length ? { blocks: blocks.map(j => X.name(j)).concat(holderAsBlock ? [X.name(where.holder)] : []) } : {}),
      ...(idb === 'additive' ? { blocks: blocks.map(j => X.name(j)).concat(holderAsBlock ? [X.name(where.holder)] : []) } : {}), ...(useCov ? { covariate: X.name(cov) } : {}) })), { rows: recs.map(q => q.r) });
  }

  /* ---- counts and tables, survival (SPEC section 4, fourth and fifth rows) ---- */
  const plan = (o, names) => {   // the groups in the plan's order, else first appearance; null when the order is not the groups
    if (o.order === undefined || o.order === null) return names;
    const want = Array.isArray(o.order) ? o.order.map(x => (blank(x) ? '' : norm(x))) : null;
    return want && want.length === names.length && new Set(want).size === want.length && want.every(n => names.includes(n)) ? want : null;
  };
  const blockCols = (L, where) => where.at('given').concat(where.at('kind')).filter(j => L.cols[j].compare === 'allow').concat(L.sheet.startRepeat ? [] : where.at('start'), where.at('source')).sort((a, b) => a - b);
  const timeCol = (L, where) => { const t = where.measures.find(j => L.cols[j].sort === 'time'); return t === undefined ? where.measure : t; };
  /* a yes or no or a category per unit has no summary a table test may take (rule 3): the door that reads the holder instead */
  const noSummary = binary => refuse('unit_summary_not_in_engine', binary ? { instead: 'clustered', detail: { outcome: 'binary' } } : { instead: 'clusteredcat' });
  function countsFamily(cols, L, ch, o, where, eng) {
    /* gcmh with two questions (job dead-paths, 6 Dec 2026): the second question is a stratum, beside anything allowed for */
    const second = ch.id === 'gcmh' && ch.factors === 'two' ? where.at('given').concat(where.at('kind')).filter(j => L.cols[j].compare !== 'allow' && j !== where.group) : [];
    const id = String(ch.id), y = where.measure, blocks = second.concat(blockCols(L, where)).sort((a, b) => a - b);
    const binary = id === 'fisher' || id === 'cmh' || id === 'binomial' || (L.cols[y].sort === 'yesno');
    if (id === 'binomial' || id === 'chisqgof') {
      /* a row with a unit's code and no answer is a unit with its answer missing, left out and counted (both tests; chisqgof since 2b) */
      const R = readRows(cols, L, ch, where, { design: [], values: [{ key: 'y', col: y, kind: id === 'binomial' ? 'yn' : 'text' }], idRows: true }); if (R.ok === false) return R;
      if (severalRows(R)) return noSummary(id === 'binomial');
      const X = R.X, unit = unitFact(R, where, R.recs.length), columns = { group: -1, measure: y, id: where.id, unit: R.U.ucol };
      /* each unit's code given once (families/share.js says each count is one independent unit only when this was checked) */
      const codesOnce = () => { if (where.id >= 0) { const codes = R.recs.map(q => norm(X.cell(where.id, q.r))); if (codes.length && new Set(codes).size === codes.length) X.notes.push({ code: 'unit_codes_unique' }); } };
      if (id === 'binomial') {
        /* the expected share: the plan's option, else the share typed in the questions, yes first (qflow.js chosen: expectedParts) */
        const parts = Array.isArray(ch.expectedParts) ? ch.expectedParts : null;
        const value = o.value !== undefined && o.value !== null ? o.value : parts && parts.length === 2 && parts.every(v => typeof v === 'number' && v > 0) ? parts[0] / (parts[0] + parts[1]) : undefined;
        if (typeof value !== 'number' || !Number.isFinite(value)) return refuse('option_missing', { detail: 'value' });
        /* the parts as typed, for the words "75% (3 to 1)", when they are the share the engine is given (families/share.js) */
        codesOnce();
        if (parts && parts.length === 2 && parts.every(v => typeof v === 'number' && v > 0) && Math.abs(parts[0] / (parts[0] + parts[1]) - value) < 1e-12) X.notes.push({ code: 'expected_share_parts', value: parts.slice() });
        /* the share is the sealed plan's (families/share.js says "set before the data" only then) */
        const sp = o.sealedParts;
        if (Array.isArray(sp) && sp.length === 2 && sp.every(v => typeof v === 'number' && Number.isFinite(v) && v > 0) && Math.abs(sp[0] / (sp[0] + sp[1]) - value) < 1e-12) X.notes.push({ code: 'parts_as_sealed' });
        return done(X, X.run(id, { successes: R.recs.filter(q => q.v.y === 1).length, trials: R.recs.length }, { p0: value }, unit, columns));
      }
      if (!Array.isArray(o.expected)) return refuse('option_missing', { detail: 'expected' });
      /* o.levels (families/share.js buildOptions, job binomial-chisq 2b): the kinds paired with o.expected, in its order; a kind
         not in the file is counted as 0, a value that is not one of them refuses (no value is ever dropped unseen) */
      let levels = L.cols[y].order || [...new Set(R.recs.map(q => q.v.y))];
      if (o.levels !== undefined && o.levels !== null) {
        const lv = Array.isArray(o.levels) ? o.levels.map(v => norm(v)) : null;
        if (!lv || lv.length !== o.expected.length || lv.some(v => !v) || new Set(lv).size !== lv.length) return refuse('levels_not_the_expected');
        levels = lv;
      }
      codesOnce();
      /* a sealed plan fixes the parts (job binomial-chisq 2b, fix round): the parts used must be its parts, as a share, in any order
         (which kind gets which part is matched after the data are seen); otherwise nothing is run */
      if (Array.isArray(o.sealedParts)) {
        const share = ps => (Array.isArray(ps) && ps.length && ps.every(v => typeof v === 'number' && Number.isFinite(v) && v > 0) ? ps.map(v => v / ps.reduce((a, b) => a + b, 0)).sort((a, b) => a - b) : null);
        const a = share(o.expected), b = share(o.sealedParts);
        if (!a || !b || a.length !== b.length || a.some((v, i) => Math.abs(v - b[i]) > 1e-9)) return refuse('parts_differ_from_sealed_plan');
        X.notes.push({ code: 'parts_as_sealed' });
      }
      const stray = R.recs.find(q => !levels.includes(q.v.y)); if (stray) return X.bad('value_not_paired', y, stray.r, stray.v.y);
      X.notes.push({ code: 'counts_in_the_order', value: levels.slice() });
      /* the parts as given, for the words "9 : 3 : 3 : 1" (families/share.js) */
      if (o.expected.every(v => typeof v === 'number' && Number.isFinite(v) && v > 0)) X.notes.push({ code: 'expected_parts', value: o.expected.slice() });
      return done(X, X.run(id, { counts: levels.map(l => R.recs.filter(q => q.v.y === l).length) }, { expected: o.expected.slice() }, unit, columns));
    }
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    if (id === 'gcmh' && ch.inTurn) return gcmhInTurn(cols, L, ch, o, where, binary);
    const strata = ['cmh', 'gcmh', 'vanelteren', 'vanelteren3'].includes(id), ranks = id === 'vanelteren' || id === 'vanelteren3';
    if (strata && !blocks.length) return refuse('label_missing', { detail: 'start_or_source' });
    const design = [{ key: 'factor', col: where.group }].concat(blocks.map((j, i) => ({ key: 'block' + (i + 1), col: j })));
    const bkeys = blocks.map((j, i) => 'block' + (i + 1)), stratum = q => bkeys.map(k => q.d[k]).join(' | ');
    if (id === 'nbreg') {
      /* counts with their time at risk: the exposure is a label the panel does not ask yet (SPEC section 5, gaps) */
      if (where.exposure < 0) return refuse('label_missing', { detail: 'exposure' });
      const covs = where.at('covariate');
      const R = readRows(cols, L, ch, where, { design, values: [{ key: 'y', col: y, kind: 'number' }, { key: 'e', col: where.exposure, kind: 'number' }].concat(covs.map((j, i) => ({ key: 'c' + i, col: j, kind: 'number' }))), given: 'factor' });
      if (R.ok === false) return R;
      const X = R.X, sides = plan(o, [...new Set(R.recs.map(q => q.d.factor))]); if (!sides) return refuse('order_not_the_groups');
      const input = { sides, y: R.recs.map(q => q.v.y), exposure: R.recs.map(q => q.v.e), side: R.recs.map(q => sides.indexOf(q.d.factor)), covariates: {} };
      blocks.forEach((j, i) => { input.covariates[X.name(j)] = R.recs.map(q => q.d['block' + (i + 1)]); });
      covs.forEach((j, i) => { input.covariates[X.name(j)] = R.recs.map(q => q.v['c' + i]); });
      if (R.U.ucol >= 0) input.holder = R.recs.map(q => q.u);
      return done(X, X.run(id, input, o.sesoi !== undefined && o.sesoi !== null ? { sesoi: o.sesoi } : {}, unitFact(R, where, R.recs.length), { group: where.group, measure: y, id: where.id, unit: R.U.ucol }));
    }
    if (id === 'splitsex' || id === 'clusteredcat') {
      if (where.holder < 0) return refuse('label_missing', { detail: 'holder' });
      const sex = id === 'splitsex' ? where.at('kind').find(j => j !== where.group) : undefined;
      if (id === 'splitsex' && sex === undefined) return refuse('label_missing', { detail: 'kind' });
      /* clusteredcat given in turn: each holder had every condition, one per period; the period is the date column (job last-routes, 6 Dec 2026) */
      const turn = id === 'clusteredcat' && !!ch.inTurn;
      if (turn && where.date < 0) return refuse('label_missing', { detail: 'date' });
      const R = readRows(cols, L, ch, where, { design: [{ key: 'factor', col: where.group }, { key: 'holder', col: where.holder }].concat(id === 'splitsex' ? [{ key: 'sex', col: sex }] : [], turn ? [{ key: 'period', col: where.date }] : []), values: [{ key: 'y', col: y, kind: id === 'splitsex' ? 'number' : 'text' }], given: 'factor' });
      if (R.ok === false) return R;
      const X = R.X, sides = plan(o, [...new Set(R.recs.map(q => q.d.factor))]); if (!sides) return refuse('order_not_the_groups');
      /* the holder is the unit of these doors whatever else is labelled: its label read within the thing given when used twice */
      const seen = new Map(); let reused = false;
      if (!turn) for (const q of R.recs) { if (seen.has(q.d.holder) && seen.get(q.d.holder) !== q.d.factor) reused = true; seen.set(q.d.holder, q.d.factor); }
      const hold = q => (reused ? q.d.holder + ' (' + q.d.factor + ')' : q.d.holder);
      if (reused && !X.notes.some(n => n.code === 'holder_labels_read_within_groups')) X.notes.push({ code: 'holder_labels_read_within_groups' });
      const unit = { level: 'holder', column: X.name(where.holder), n: new Set(R.recs.map(hold)).size, rows: R.recs.length }, columns = { group: where.group, measure: y, id: where.id, unit: where.holder };
      if (id === 'splitsex') return done(X, X.run(id, { sides, rows: R.recs.map(q => ({ side: q.d.factor, holder: hold(q), sex: q.d.sex, value: q.v.y })) }, {}, unit, columns));
      return done(X, X.run(id, Object.assign({ group: R.recs.map(q => q.d.factor), holder: R.recs.map(hold), outcome: R.recs.map(q => q.v.y) }, turn ? { period: R.recs.map(q => q.d.period) } : {}), { group: 'group', holder: 'holder', outcome: 'outcome', ...(turn ? { period: 'period' } : {}), control: o.control !== undefined && o.control !== null && o.control !== '' ? norm(o.control) : sides[0] }, unit,
        Object.assign({}, columns, { names: [X.name(where.group)], holderName: X.name(where.holder) })));   /* the columns by name for the words (job survival extras, 5 Dec 2026) */
    }
    const R = readRows(cols, L, ch, where, { design, values: [{ key: 'y', col: y, kind: ranks ? 'number' : binary ? 'yn' : 'text' }], given: 'factor' });
    if (R.ok === false) return R;
    const X = R.X, rows = R.recs.length;
    let recs = R.recs, averaged = false;
    if (severalRows(R)) {
      if (!ranks) return noSummary(binary);
      const m = meanRows(R, eng, design.map(c => c.key), ['y']); if (!Array.isArray(m)) return m;
      recs = m; averaged = true;
    }
    const sides = plan(o, [...new Set(recs.map(q => q.d.factor))]); if (!sides) return refuse('order_not_the_groups');
    const groupsOf = rs => sides.map(n => ({ name: n, values: rs.filter(q => q.d.factor === n).map(q => q.v.y) }));
    const input = strata ? [...new Set(recs.map(stratum))].map(k => ({ key: k, groups: groupsOf(recs.filter(q => stratum(q) === k)) })) : groupsOf(recs);
    if (!strata && blocks.length) return refuse('design_not_mapped', { detail: { what: 'allowing_for_something_with_this_test', id } });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run(id, input, o.sesoi !== undefined && o.sesoi !== null ? { sesoi: o.sesoi } : {}, unitFact(R, where, rows, averaged), { group: where.group, measure: y, id: where.id, unit: R.U.ucol }));
  }
  /* gcmh given in turn (job dead-paths-3a, 6 Dec 2026; two science checks: vcdExtra::CMHtest with the subject as the stratum): each one had every
     condition, one after the other, and gave a category under each; each one is a stratum of its own (the conditions as rows, the categories as
     columns) and the generalised CMH test for general association adds them up. One missing a condition, or with two rows under one, is refused
     by name: it carries no information and is never dropped quietly */
  function gcmhInTurn(cols, L, ch, o, where, binary) {
    if (where.id < 0) return refuse('label_missing', { detail: 'id' });
    const y = where.measure, R = readRows(cols, L, ch, where, { design: [{ key: 'factor', col: where.group }], values: [{ key: 'y', col: y, kind: binary ? 'yn' : 'text' }] });
    if (R.ok === false) return R;
    const X = R.X, sides = plan(o, [...new Set(R.recs.map(q => q.d.factor))]); if (!sides) return refuse('order_not_the_groups');
    const unitOfRec = q => (q.u !== null ? q.u : norm(X.cell(where.id, q.r))), by = new Map();
    for (const q of R.recs) { const u = unitOfRec(q); if (!by.has(u)) by.set(u, new Map()); const m = by.get(u); if (!m.has(q.d.factor)) m.set(q.d.factor, []); m.get(q.d.factor).push(q.v.y); }
    const twice = [...by].filter(([, m]) => [...m.values()].some(v => v.length > 1)).map(([u]) => u);
    if (twice.length) return refuse('unit_condition_repeated', { detail: { units: twice.slice(0, 5), count: twice.length } });
    const short = [...by].filter(([, m]) => sides.some(n => !m.has(n))).map(([u, m]) => ({ u, missing: sides.filter(n => !m.has(n)) }));
    if (short.length) return refuse('unit_missing_condition', { detail: { units: short.slice(0, 5).map(x => x.u), conditions: short[0].missing, count: short.length } });
    const input = [...by].map(([u, m]) => ({ key: u, groups: sides.map(n => ({ name: n, values: m.get(n).slice() })) }));
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const unit = { level: 'one', column: X.name(where.id), n: by.size, rows: R.recs.length, inTurn: true };
    return done(X, X.run('gcmh', input, {}, unit, { group: where.group, measure: y, id: where.id, unit: where.id }));
  }
  /* icluster: deaths seen only at checks (tally/QUESTIONS.md, 6 Dec 2026, decided A by two science checks). Each row: the day last seen alive
     (never empty; 0 for one already dead at the first check) and the day found dead, later than it; "Found dead" empty with the reason "Still alive
     at the end" or "Lost" is right-censored (null, as R Surv interval2 NA); empty with no reason is refused; any other reason leaves the row out.
     What is given and the line are the two factors (two levels each), the holder the cluster. */
  const CENSORED = ['alive_at_end', 'lost_to_follow'];
  function intervalTimes(cols, L, ch, o, where) {
    if (where.seenAlive < 0) return refuse('label_missing', { detail: 'last_seen_alive' });
    if (where.foundDead < 0) return refuse('label_missing', { detail: 'found_dead' });
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    if (where.holder < 0) return refuse('label_missing', { detail: 'holder' });
    const bys = where.at('given').concat(where.at('kind')).filter(j => L.cols[j].compare !== 'allow' && j !== where.group).sort((a, b) => a - b);
    if (!bys.length) return refuse('labels_and_choice_disagree', { detail: { missing: 'column_to_compare', found: 1, needed: 2 } });
    const X = sheetOf(cols, L, where), sa = where.seenAlive, fd = where.foundDead, by = bys[0], recs = [];
    for (let r = 0; r < X.rows; r++) {
      const cells = [where.group, by, sa, fd].map(j => X.cell(j, r));
      if (cells.every(blank) && (where.id < 0 || blank(X.cell(where.id, r)))) continue;
      const m = [sa, fd].map(j => X.marked(r, j)).find(Boolean);
      if (m) { X.leave(m.why ? String(m.why) : 'left_out', r); continue; }
      if (blank(cells[0]) || blank(cells[1])) { X.leave('no_group', r); continue; }
      if (where.id >= 0 && blank(X.cell(where.id, r))) { X.leave('no_id', r); continue; }
      if (blank(X.cell(where.holder, r))) { X.leave('no_holder', r); continue; }
      if (blank(cells[2])) return refuse('last_seen_alive_blank', { detail: { column: X.name(sa) }, rows: [r] });
      const a = num(cells[2]); if (Number.isNaN(a) || a < 0) return X.bad('values_not_numbers', sa, r, cells[2]);
      let f = null;
      if (blank(cells[3])) {
        const why = X.blankWhy(r, fd);
        if (why === 'blank') return refuse('found_dead_blank', { detail: { column: X.name(fd) }, rows: [r] });
        if (!CENSORED.includes(why)) { X.leave(why, r); continue; }
      } else {
        f = num(cells[3]); if (Number.isNaN(f)) return X.bad('values_not_numbers', fd, r, cells[3]);
        if (!(f > a)) return refuse('found_dead_not_after_seen_alive', { detail: { seen: a, found: f }, rows: [r] });
      }
      recs.push({ r, a, f, g: norm(cells[0]), w: norm(cells[1]), h: norm(X.cell(where.holder, r)) });
    }
    const sides = plan(o, [...new Set(recs.map(q => q.g))]); if (!sides) return refuse('order_not_the_groups');
    const within = L.cols[by].order ? L.cols[by].order.map(norm) : [...new Set(recs.map(q => q.w))];
    if (sides.length !== 2 || within.length !== 2 || recs.some(q => !within.includes(q.w))) return refuse('design_not_mapped', { detail: { what: 'two_levels_needed', column: X.name(sides.length !== 2 ? where.group : by), found: sides.length !== 2 ? sides.length : within.length } });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const input = { lastAlive: recs.map(q => q.a), foundDead: recs.map(q => q.f), treatment: recs.map(q => q.g), within: recs.map(q => q.w), cluster: recs.map(q => q.h) };
    const unit = { level: 'holder', column: X.name(where.holder), n: new Set(input.cluster).size, rows: recs.length };
    return done(X, X.run('icluster', input, { treatmentLevels: sides, withinLevels: within }, unit,
      { group: where.group, measure: sa, id: where.id, unit: where.holder, names: [X.name(where.group), X.name(by)], holderName: X.name(where.holder) }));
  }
  function survivalFamily(cols, L, ch, o, where) {
    const id = String(ch.id), t = timeCol(L, where), blocks = blockCols(L, where);
    /* which column says the event happened, and the checks of deaths seen only at checks, are labels the panel does not ask yet */
    /* icluster: each death seen only at checks, between the last check it was seen alive and the check it was found dead. Both columns are asked
       for by name; how a one still alive at the end is entered waits for Daniel's decision (docs/jobs/allow-for-2026-12-06/NOTES.md), so with both
       columns there it is not run yet (job allow-for, 6 Dec 2026) */
    if (id === 'icluster') return intervalTimes(cols, L, ch, o, where);
    if (where.event < 0) return refuse('label_missing', { detail: 'event' });
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    const bys = where.at('given').concat(where.at('kind')).filter(j => L.cols[j].compare !== 'allow' && j !== where.group).sort((a, b) => a - b);
    const nBy = id === 'coxinteraction' ? 1 : id === 'cox3' ? 2 : 0;
    if (bys.length < nBy) return refuse('labels_and_choice_disagree', { detail: { missing: 'column_to_compare', found: bys.length + 1, needed: nBy + 1 } });
    if (id === 'stratlogrank' && !blocks.length) return refuse('label_missing', { detail: 'start_or_source' });
    if ((id === 'kaplanmeier' || id === 'cox3') && blocks.length) return refuse('design_not_mapped', { detail: { what: 'allowing_for_something_with_this_test', id } });
    if (id === 'vialfrailty' && where.holder < 0) return refuse('label_missing', { detail: 'holder' });
    const design = [{ key: 'factor', col: where.group }].concat(bys.slice(0, nBy).map((j, i) => ({ key: 'by' + (i + 1), col: j })), blocks.map((j, i) => ({ key: 'block' + (i + 1), col: j })));
    /* the event first: a blank event leaves the row out; then a blank time refuses, never censoring */
    const R = readRows(cols, L, ch, where, { design, values: [{ key: 'e', col: where.event, kind: 'yn' }, { key: 't', col: t, kind: 'time' }], given: 'factor' });
    if (R.ok === false) return R;
    const X = R.X, recs = R.recs, holder = R.U.level !== 'one';
    if (id === 'vialfrailty' && !holder) return refuse('labels_and_choice_disagree', { detail: { missing: 'holder_as_the_unit', found: R.U.level, needed: 'holder' } });
    if (id === 'cox3' && severalRows(R)) return refuse('unit_summary_not_in_engine', { instead: 'coxinteraction', detail: { id } });
    const sides = plan(o, [...new Set(recs.map(q => q.d.factor))]); if (!sides) return refuse('order_not_the_groups');
    const bkeys = blocks.map((j, i) => 'block' + (i + 1)), input = { time: recs.map(q => q.v.t), event: recs.map(q => q.v.e) }, options = {};
    if (id === 'cox3') {
      Object.assign(input, { factor: recs.map(q => q.d.factor), B: recs.map(q => q.d.by1), C: recs.map(q => q.d.by2) });
      Object.assign(options, { response: 'time', event: 'event', factor: 'factor', by: ['B', 'C'], control: o.control !== undefined && o.control !== null && o.control !== '' ? norm(o.control) : sides[0] });
    } else if (id === 'coxinteraction') {
      const seenW = [...new Set(recs.map(q => q.d.by1))], named = Array.isArray(ch.f2names) ? ch.f2names.map(norm) : null;
      /* the line against each of several controls in turn (job last-routes, 6 Dec 2026): the levels with the line last, from the
         chooser's names (controls first, the line last) or the column's own order; never guessed from the order of the rows */
      const byName = named && named.length === seenW.length && seenW.every(v => named.includes(v)) ? named : null;
      const within = L.cols[bys[0]].order || byName || seenW;
      if (within.length > 2 && !(ch.controls >= 2 && within.length === ch.controls + 1)) return refuse('design_not_mapped', { detail: { what: 'two_levels_needed', column: X.name(bys[0]), found: within.length } });
      if (within.length > 2 && !L.cols[bys[0]].order && !byName) return refuse('design_not_mapped', { detail: { what: 'which_level_is_the_line', column: X.name(bys[0]), found: within.length } });
      if (within.length < 2 || recs.some(q => !within.includes(q.d.by1))) return refuse('design_not_mapped', { detail: { what: 'two_levels_needed', column: X.name(bys[0]), found: within.length } });
      Object.assign(input, { treatment: recs.map(q => q.d.factor), within: recs.map(q => q.d.by1) });
      Object.assign(options, { treatmentLevels: sides, withinLevels: within.slice() });
    } else { input.group = recs.map(q => q.d.factor); options.order = sides; }
    if (holder && id !== 'cox3') input.cluster = recs.map(q => q.u);
    if (bkeys.length) input.strata = recs.map(q => bkeys.map(k => q.d[k]).join(' | '));
    /* coxinteraction stratified (job dead-paths-3a, 6 Dec 2026; two science checks): a warning when a stratum has fewer than 5 events, as its
       own baseline hazard then rests on very little */
    if (id === 'coxinteraction' && bkeys.length) { const ev = new Map(); input.strata.forEach((k, i) => ev.set(k, (ev.get(k) || 0) + (input.event[i] ? 1 : 0))); if (Math.min(...ev.values()) < 5) X.warnings.push('stratum_few_events'); }
    if (o.sesoi !== undefined && o.sesoi !== null) options.sesoi = o.sesoi;
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run(id, input, options, unitFact(R, where, recs.length), { group: where.group, measure: t, id: where.id, unit: R.U.ucol,
      ...(id === 'cox3' ? { names: [where.group].concat(bys.slice(0, 2)).map(j => X.name(j)), event: X.name(where.event) } : {}),   /* cox3: the three factors' columns by name (job wire-three) */
      ...(id === 'coxinteraction' ? { names: [where.group, bys[0]].map(j => X.name(j)), event: X.name(where.event), ...(blocks.length ? { strata: blocks.map(j => X.name(j)) } : {}) } : {}),
      ...(id === 'vialfrailty' ? { names: [X.name(where.group)], holderName: X.name(where.holder), event: X.name(where.event) } : {}) }));   /* coxinteraction: both factors' columns by name (job survival extras, 5 Dec 2026) */
  }

  /* ---- correlation and agreement: two columns set against each other, place i the same unit in both (SPEC section 4) ---- */
  function alignedFamily(cols, L, ch, o, where, eng) {
    /* job stats-g13-s1 (row 13.9): Bowker's and the Stuart-Maxwell tests read two ratings of each unit as Cohen's kappa does (categories as text) */
    const id = String(ch.id), js = where.measures.slice(0, 2), agree = id === 'blandaltman' || id === 'kappa' || id === 'wkappa' || id === 'symmetry', cat = id === 'kappa' || id === 'wkappa' || id === 'symmetry';
    if (js.length < 2) return refuse('label_missing', { detail: 'second_measure' });
    const X = sheetOf(cols, L, where), U = unitOf(L, where, ch, X.notes, X.warnings); if (U.ok === false) return U;
    if (agree) { const side = sideBySide(cols, L, js, X.name); if (side && side.reason === 'units_differ') return side; }
    /* scores: numbers as typed, or words read in the order the label gives (low to high) */
    const order = id === 'wkappa' ? L.cols[js[0]].order || L.cols[js[1]].order : null;
    const words = !!order && order.some(l => Number.isNaN(num(l)));
    const recs = [];
    for (let r = 0; r < X.rows; r++) {
      const cells = js.map(j => X.cell(j, r));
      const named = [where.id, U.ucol].some(j => j >= 0 && !blank(X.cell(j, r)));   /* padding only when the id or holder is blank too */
      if (cells.every(blank) && !named) continue;
      const m = js.map(j => X.marked(r, j)).find(Boolean);
      if (m) { X.leave(m.why ? String(m.why) : 'left_out', r); continue; }
      if (cells.every(blank)) { X.leave(X.blankWhy(r, js[0]), r); continue; }
      if (cells.some(blank)) { X.leave('incomplete', r); continue; }
      if (where.id >= 0 && blank(X.cell(where.id, r))) { X.leave('no_id', r); continue; }
      if (U.ucol >= 0 && blank(X.cell(U.ucol, r))) { X.leave('no_holder', r); continue; }
      const xs = [];
      for (let i = 0; i < 2; i++) {
        const t = cells[i];
        if (id === 'kappa' || id === 'symmetry') xs.push(norm(t));
        else if (words) { const at = order.indexOf(norm(t)); if (at < 0) return X.bad('value_not_a_level', js[i], r, t); xs.push(at + 1); }
        else { const x = num(t); if (Number.isNaN(x)) return X.bad('values_not_numbers', js[i], r, t); xs.push(x); }
      }
      recs.push({ r, u: U.ucol >= 0 ? norm(X.cell(U.ucol, r)) : null, xs });
    }
    const rows = recs.length, n = U.ucol >= 0 ? new Set(recs.map(q => q.u)).size : rows;
    let a = recs.map(q => q.xs[0]), b = recs.map(q => q.xs[1]), averaged = false;
    if (n < rows) {
      if (cat) return refuse('unit_summary_not_in_engine', { instead: 'one_rating_per_unit', detail: { id } });
      const m = unitMeans(eng, recs.map(q => q.u), U.average, [{ values: a, how: 'mean' }, { values: b, how: 'mean' }]); if (!m.ok) return m;
      a = m.cols[0]; b = m.cols[1]; averaged = true; X.warnings.push(AVERAGED);
    }
    const options = {};
    if (o.sesoi !== undefined && o.sesoi !== null) options.sesoi = o.sesoi;
    if (order) { options.levels = words ? order.map((l, i) => i + 1) : order.map(Number); if (words) X.notes.push({ code: 'scores_read_in_order', value: order.slice() }); }
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const unit = Object.assign({ level: U.level, column: U.ucol >= 0 ? X.name(U.ucol) : null, n, rows }, averaged ? { averaged: true } : {},
      /* the second rating's column, which the report's table of the rows shows beside the first (report-page.js runInputs; job stats-g13-s1) */
      id === 'symmetry' ? { design: { factors: [X.name(js[1])] } } : {});
    /* the 0-based sheet row of each pair (of the first row of a unit, when rows were averaged to unit means), for the pictures that name a row */
    let at = recs.map(q => q.r);
    if (averaged) { const seen = new Map(); recs.forEach(q => { if (!seen.has(q.u)) seen.set(q.u, q.r); }); at = [...seen.values()]; }
    return Object.assign(done(X, X.run(id, [{ name: X.name(js[0]), values: a }, { name: X.name(js[1]), values: b }], options, unit, { group: -1, measure: js[0], id: where.id, unit: U.ucol })), { rows: at });
  }
  /* ---- the checks of the data (job stats-g1-s2, 9 Dec 2026): one variance against a claimed SD and the distribution fit read one measure column;
     Mardia's test reads every measure column (several variables on each unit); Box's M those and the group column; Bartlett-Box F one measure and the
     group column. One row is one unit: rows of one holder are refused (the engine's unit means are not used for these) ---- */
  const CHECKS = ['one_variance', 'distribution_fit', 'mardia', 'box_m', 'bartlett_box'];
  /* Bartlett-Box F on a sheet with one column for each group: the groups are the columns, as groupsFamily reads them */
  function checksColumns(cols, L, where, id) {
    const X = sheetOf(cols, L, where), js = where.measures, side = sideBySide(cols, L, js, X.name); if (side) return side;
    const groups = [];
    for (const j of js) {
      const values = [];
      for (let r = 0; r < X.rows; r++) {
        const t = X.cell(j, r);
        if (X.marked(r, j)) { const m = X.marked(r, j); X.leave(m.why ? String(m.why) : 'left_out', r); continue; }
        if (blank(t)) { if (!L.cols[j].blanksAt.has(r)) continue; X.leave(X.blankWhy(r, j), r); continue; }
        const x = scoreNum(L.cols[j], t);
        if (Number.isNaN(x)) return X.bad(wordsOf(L.cols[j]) ? 'value_not_a_level' : 'values_not_numbers', j, r, t);
        values.push(x);
      }
      groups.push({ name: X.name(j).replace(/\s*\([^)]*\)\s*$/, '').trim(), values });
    }
    return done(X, X.run(id, { groups }, {}, { level: 'one', column: null, n: groups.reduce((a, g) => a + g.values.length, 0), rows: groups.reduce((a, g) => a + g.values.length, 0) }, { group: -1, measure: -1, id: where.id, unit: -1 }));
  }
  function checksFamily(cols, L, ch, o, where, eng) {
    const id = String(ch.id), multi = id === 'mardia' || id === 'box_m', grouped = id === 'box_m' || id === 'bartlett_box';
    /* one column for each group (wide, unpaired): the columns are the groups, so the same data give the same tests as the long layout (job stats-g1-s2, 10 Dec 2026) */
    if (where.wide && !L.sheet.paired && !multi && where.measures.length >= 2) {
      if (!grouped) return refuse('needs_one_group', { detail: { groups: where.measures.length } });
      if (L.sheet.unpaired) return checksColumns(cols, L, where, id);   /* only a sheet that says its columns are not paired: unknown is not read as groups */
      return refuse('paired_unknown');
    }
    const js = multi ? where.measures.slice() : [where.measure];
    if (multi && js.length < 2) return refuse('label_missing', { detail: 'second_measure' });
    if (grouped && where.group < 0) return refuse('label_missing', { detail: 'given' });
    /* the claimed SD is its own entry (choice.claimedSd), never the plan's fixed value, which is a level of the measure (job stats-g1-s2 fix round 1) */
    const claimed = o.claimedSd !== undefined && o.claimedSd !== null ? o.claimedSd : ch.claimedSd;
    /* one column of values, one group: a group column with several groups would pool them, so these refuse (the groups tests are Box M and Bartlett-Box) */
    if (!grouped && where.group >= 0) { const gs = new Set(cols[where.group].cells.filter(v => !blank(v)).map(norm)); if (gs.size > 1) return refuse('needs_one_group', { detail: { groups: gs.size } }); }
    if (id === 'one_variance' && !(typeof claimed === 'number' && Number.isFinite(claimed) && claimed > 0)) return refuse('no_claimed_sd');
    const R = readRows(cols, L, ch, where, { design: grouped ? [{ key: 'g', col: where.group }] : [], values: js.map((j, i) => ({ key: 'y' + i, col: j, kind: 'number' })) });
    if (R.ok === false) return R;
    const X = R.X;
    if (severalRows(R)) return refuse('unit_summary_not_in_engine', { detail: { id } });
    const names = js.map(j => X.name(j)), mat = R.recs.map(q => js.map((j, i) => q.v['y' + i]));
    let input, options = {};
    if (id === 'one_variance' || id === 'distribution_fit') input = { name: names[0], values: mat.map(r => r[0]) };
    else if (id === 'mardia') input = { names, matrix: mat };
    else if (id === 'box_m') input = { names, matrix: mat, labels: R.recs.map(q => q.d.g) };
    else {
      const seen = [...new Set(R.recs.map(q => q.d.g))], order = Array.isArray(o.order) && o.order.length ? o.order.map(norm).filter(n => seen.includes(n)) : [];
      const sides = order.length === seen.length ? order : seen;
      input = { groups: sides.map(n => ({ name: n, values: R.recs.filter(q => q.d.g === n).map(q => q.v.y0) })) };
    }
    if (id === 'one_variance') options.sd = claimed;
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run(id, input, options, unitFact(R, where, R.recs.length), { group: grouped ? where.group : -1, measure: js[0], id: where.id, unit: R.U.ucol }));
  }
  /* ---- a curve over doses: the doses are the numbers of the column that says what was given ---- */
  function curveFamily(cols, L, ch, o, where, eng) {
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    const y = where.measure, R = readRows(cols, L, ch, where, { design: [], values: [{ key: 'dose', col: where.group, kind: 'number' }, { key: 'y', col: y, kind: 'number' }] });
    if (R.ok === false) return R;
    const X = R.X, rows = R.recs.length;
    let dose = R.recs.map(q => q.v.dose), ys = R.recs.map(q => q.v.y), averaged = false;
    if (severalRows(R)) {
      const m = unitMeans(eng, R.recs.map(q => q.u), R.U.average, [{ values: ys, how: 'mean' }, { values: dose, how: 'same' }]);
      if (!m.ok) return m.reason === 'holder_spans_several_levels' ? Object.assign(m, { detail: { column: X.name(where.group) } }) : m;
      ys = m.cols[0]; dose = m.cols[1].map(Number); averaged = true; X.warnings.push(AVERAGED);
    }
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run(String(ch.id), { dose, y: ys }, {}, unitFact(R, where, rows, averaged), { group: where.group, measure: y, id: where.id, unit: R.U.ucol }));
  }

  /* only a column read as numbers has its missing text (NA, -, .) set aside: where the text is a value (a yes or no, a category such as an allele or
     Namibia, a rating of kappa, the levels of a score, a survival column) it is kept as it is */
  const NUMERIC_COUNTS = ['vanelteren', 'vanelteren3', 'nbreg', 'splitsex'];
  function readsNumbers(ch, L, j) {
    const id = String(ch.id), c = L.cols[j] || {};
    if (YN_DOORS.includes(id) || ['kappa', 'wkappa', 'ordinal2', 'ordinal3', 'logit2', 'logit3', /* job stats-g13-s1 */ 'symmetry', 'reri'].includes(id)) return false;
    if (LATER.B5.includes(id) && !NUMERIC_COUNTS.includes(id)) return false;
    return !(c.sort === 'yesno' || c.order);
  }
  /* the ledger of a run that read its columns by name (curves, designs, typed rows): from the run's own record of rows left out.
     A unit is a row here unless the run read several rows into one unit, when only the rows are said (subunits) */
  function runLedger(run) {
    const u = isRec(run.unit) ? run.unit : {}, n = Number.isInteger(u.n) ? u.n : null, rowsIn = Number.isInteger(u.rows) ? u.rows : n;
    const whys = new Map();
    for (const x of Array.isArray(run.left) ? run.left : []) for (const r of x.rows || []) { if (!whys.has(r)) whys.set(r, new Set()); whys.get(r).add(String(x.why)); }
    const cat = w => ([...w].some(x => UNASSIGNED_WHY.includes(x)) ? 'unassigned' : w.has('incomplete') ? 'incomplete' : w.has('blank') ? 'blank' : 'excluded');
    const rowUnits = n !== null && rowsIn === n;
    const omittedUnits = rowUnits ? [...whys].sort((a, b) => a[0] - b[0]).map(([r, w]) => ({ id: 'row ' + (r + 1), group: '', rows: [r], reason: cat(w), reasons: LEDGER_PRIORITY.filter(x => x === cat(w)), text: '', on: [] })) : [];
    const omitted = { total: omittedUnits.length, excluded: 0, unassigned: 0, incomplete: 0, blank: 0 };
    for (const q of omittedUnits) omitted[q.reason]++;
    return { version: 1, basis: 'run', measure: [], level: 'row', within: false, entered: (n || 0) + omitted.total, analysed: n || 0, omitted, perGroup: [], testedGroups: [], omittedGroups: [], omittedUnits,
      subunits: rowUnits || n === null ? null : { entered: rowsIn + whys.size, analysed: rowsIn }, consistent: n !== null, engineN: n, disagree: [] };
  }
  function build(arg) {
    const run = build0(arg);
    if (run && run.ok === true && !run.ledger && run.id !== 'fromsummary' && (Array.isArray(run.left) || isRec(run.unit))) { try { run.ledger = runLedger(run); } catch (e) { run.ledger = { version: 1, error: String(e && e.message || e), consistent: false }; } }
    return run;
  }
  function build0(arg) {
    const a = arg || {}, rawCols = a.cols, ch = a.chosen, o = isRec(a.options) ? a.options : {};
    if (!Array.isArray(rawCols) || rawCols.some(c => !isRec(c) || !Array.isArray(c.cells))) return refuse('bad_input', { detail: 'cols' });
    const cols = normalizeEuroCols(rawCols);
    if (!isRec(ch) || typeof ch.id !== 'string' || ch.id === '' || ch.describe || ch.unsupported || ch.family || ch.id === 'several') return refuse('nothing_to_run');
    if (ch.id === 'e_value') return g9Evalue(ch);   /* typed numbers, no column read (job stats-g9-s1) */
    if (ch.id === 'mixture_design' || ch.id === 'extreme_vertices_design') return typedMixDesign(ch);   /* typed numbers, no column read (job stats-g3-s4) */
    if (G11.includes(ch.id) && !g11NeedsSheet(ch)) return g11Family(null, null, ch, o);
    if (G11C.includes(ch.id) && !g11cNeedsSheet(ch)) return g11cFamily(null, null, ch, o);   /* typed rows, no column read (job stats-g11-s3) */
    if (G10D.includes(ch.id) && !g10dNeedsSheet(ch)) return g10dFamily(null, null, ch, o);   /* typed rows, no column read (job stats-g10-s4) */
    if (G11B.includes(ch.id) && !g11bNeedsSheet(ch)) return g11bFamily(null, null, ch, o);   /* typed grid or rows, no column read (job stats-g11-s2) */   /* typed rows and numbers, no column read (job stats-g11-s1) */
    if (ch.id === 'fromsummary') return summaryRun(ch);   /* the numbers typed on the "You chose" page, not the datasheet (job stats-g2-s2) */
    /* the engine: given, or the one the page has loaded (the pack sets window.TallyEngineA) */
    const eng = a.engine || root.TallyEngineA || null;
    const dup = duplicateNames(cols); if (dup) return refuse('duplicate_column_names', { detail: dup });
    const L = readLabels(a.labels, cols.length);
    if (G11.includes(ch.id)) return g11Family(cols, L, ch, o);
    if (G11C.includes(ch.id)) return g11cFamily(cols, L, ch, o);   /* columns picked by name (job stats-g11-s3) */
    if (G10D.includes(ch.id)) return g10dFamily(cols, L, ch, o);   /* columns picked by name (job stats-g10-s4) */
    if (G11B.includes(ch.id)) return g11bFamily(cols, L, ch, o);   /* columns picked by name (job stats-g11-s2) */   /* columns picked by name (job stats-g11-s1) */
    if (ch.id === 'conjoint_amce') return g9bAmce(cols, L, ch, o);
    if (G10T.includes(ch.id)) return g10tFamily(cols, L, ch, o);   /* the curve's columns are read by name (job stats-g10-s3) */
    if (G10C.includes(ch.id)) return g10cFamily(cols, L, ch, o);   /* the curve's columns are read by name, no measurement column (job stats-g10-s2) */
    if (G10B.includes(ch.id)) return g10bFamily(cols, L, ch, o);   /* the curve's columns are read by name, no measurement column (job stats-g10-s1) */   /* the rows are profiles and the respondent the cluster: no measurement column is read (job stats-g9-s2) */
    /* a robust parameter design and an optimal design read only the columns picked on the "You chose" page, with no measurement column (job stats-g3-s3) */
    if (MIX_FREE.includes(ch.id)) return freeRun(cols, L, ch);
    /* the layout of a trial reads only the names in the columns picked (job stats-g3-s4 phase 2) */
    if (PLAN_FREE.includes(ch.id)) return planRun(cols, L, ch);
    /* job stats-g5-s3: a family of P values and multiple t tests read their own columns */
    if (G5S3_OWN.includes(ch.id)) { const w0 = locate(cols, L, o); return !w0.ok ? w0 : ch.id === 'multiple_t_tests' ? g5s3TRun(cols, L, ch, o, w0) : g5s3PRun(cols, L, ch, o, w0); }
    const where = locate(cols, L, o);
    if (where.ok) promoteMarks(L, activeCols(L, where, ch.id));
    const led = r => { if (r && r.ok === true && !r.ledger && where.ok) { try { r.ledger = ledgerOf(cols, L, where, r, ch.id, null); } catch (e) { r.ledger = { version: 1, error: String(e && e.message || e), consistent: false }; } } return r; };
    /* a family of P values (job stats-g5-s1): read before the plan's design is checked, which is about the study, not this list */
    if (PADJ.includes(ch.id)) return where.ok ? led(padjRun(cols, L, ch, o, where)) : where;
    /* more mixed models (job stats-g7-s2): the plan's design is checked as for any test, then each reads every row itself */
    if (G7S2.includes(ch.id)) { const g2 = guard(L, ch, where.ok ? where : { wide: false }); if (g2) return g2; return where.ok ? led(g7s2Run(cols, L, ch, o, where)) : where; }
    const g = guard(L, ch, where.ok ? where : { wide: false }); if (g) return g;
    if (!where.ok) return ch.id === 'icluster' && where.detail === 'measure' ? refuse('label_missing', { detail: 'last_seen_alive' }) : where;   /* icluster: the column it asks for by name */
    /* several values from each unit (job stats-g7-s1): read before the rate per unit below, since these tests take every reading themselves */
    if (G7.includes(ch.id)) return led(g7Run(cols, L, ch, o, where));
    /* a measurement cell with text that means missing (NA, N/A, #N/A, NaN, - or .) is read as empty; the text is kept to say what was read so */
    /* one rate per unit (job dead-paths-3a, 6 Dec 2026): each unit's slope over time first, then the chosen test on one row per unit */
    if (ch.slope && !ch.reps && ch.id !== 'catslope') return rateRun(a, cols, L, ch, o, where);
    const seen = new Map(), measured = new Set([where.measure, ...(where.measures || [])].filter(j => Number.isInteger(j) && j >= 0 && readsNumbers(ch, L, j)));
    const clean = cols.map((c, j) => (!measured.has(j) ? c : Object.assign({}, c, { cells: c.cells.map((v, r) => { if (typeof v === 'string' && MISSING_TEXT.test(v.trim())) { seen.set(r + ',' + j, v.trim()); return ''; } return v; }) })));
    converted = seen.size ? seen : null;
    let run;
    try { run = conductRows(conduct(replicated(family(clean, L, ch, o, where, eng)), clean, L, where), L, where); } finally { converted = null; }
    if (run && run.ok === true && !run.ledger) { try { run.ledger = ledgerOf(clean, L, where, run, ch.id, seen); } catch (e) { run.ledger = { version: 1, error: String(e && e.message || e), consistent: false }; } }
    if (run && run.ok === true && seen.size && run.unit && run.unit.leftMissing > 0) {
      const gone = new Set((run.left || []).filter(x => x.why === 'blank' || x.why === 'incomplete').flatMap(x => x.rows)), by = new Map();
      const byRow = new Map(); for (const [k, t] of seen) { const r = Number(k.split(',')[0]); if (gone.has(r) && !byRow.has(r)) byRow.set(r, t); }   /* a row counts once, under the first text in it */
      for (const t of byRow.values()) by.set(t, (by.get(t) || 0) + 1);
      if (by.size) run.unit.leftMissingText = [...by].map(([text, count]) => ({ text, count }));
    }
    return run;
  }
  /* One rate per unit (job dead-paths-3a, 6 Dec 2026; two science checks; Matthews, Altman, Campbell and Royston 1990, BMJ 300:230): each unit's
     unweighted least-squares slope of its readings on time (on the log scale when the plan is: values at or below 0 refused, the slope read as a
     percentage change 100(e^b - 1) per unit of time), then the planned test on one row per unit, exactly as for any one value per unit (holder
     means, blocks and two questions as usual). A unit is the id (within its holder when there is one); a unit with fewer than 2 distinct times is
     left out and counted; a column that is not the same for every reading of a unit refuses; a warning when one unit gave more than twice as
     many readings as another. The rate is in the measure's unit per time unit (never the measure's own unit). */
  function rateRun(a, cols, L, ch, o, where) {
    if (L.sheet.layout === 'wide') return refuse('design_not_mapped', { detail: { what: 'rate_needs_one_reading_per_row' } });
    if (where.id < 0) return refuse('label_missing', { detail: 'id' });
    if (where.date < 0) return refuse('label_missing', { detail: 'date' });
    const y = where.measure, d = where.date, name = j => norm(cols[j].name === undefined || cols[j].name === null ? '' : cols[j].name);
    const KEEP = ['id', 'given', 'kind', 'holder', 'above', 'start', 'source', 'covariate'];
    const keep = L.cols.map((c, j) => j).filter(j => j !== y && j !== d && KEEP.includes(L.cols[j].role));
    const rows = Math.max(0, ...cols.map(c => c.cells.length)), cell = (j, r) => cols[j].cells[r], units = new Map();
    const unitKey = r => (where.holder >= 0 ? norm(cell(where.holder, r)) + '\u0001' : '') + norm(cell(where.id, r));
    let skipped = 0;
    /* the rows not read, by unit, for the ledger: a unit none of whose readings was read is entered and left out (16 Dec 2026) */
    const skips = new Map(), skip = (r, why, text) => { if (blank(cell(where.id, r))) return; const k = unitKey(r); if (!skips.has(k)) skips.set(k, { first: r, why, text, rows: [] }); const q = skips.get(k); q.rows.push(r); if (why === 'excluded' && q.why !== 'excluded') { q.why = why; q.text = text; } };
    for (let r = 0; r < rows; r++) {
      if (blank(cell(where.id, r)) && blank(cell(y, r))) continue;
      const marks = L.sheet.leftAt.get(r) || NONE;
      const mk = marks.find(x => x.col === undefined || x.col === null || x.col === y || x.col === where.id);
      if (mk) { skipped++; skip(r, 'excluded', markText(mk)); continue; }
      const v = cell(y, r), t = when(cell(d, r));
      if (blank(v) || (typeof v === 'string' && MISSING_TEXT.test(v.trim()))) { skipped++; skip(r, 'blank', typeof v === 'string' && v.trim() ? v.trim() : ''); continue; }
      if (blank(cell(where.id, r))) return refuse('label_missing', { detail: 'id', rows: [r] });
      const x = num(v);
      if (Number.isNaN(x)) return refuse('values_not_numbers', { detail: { column: name(y), value: String(v) }, rows: [r] });
      if (Number.isNaN(t)) return refuse('values_not_numbers', { detail: { column: name(d), value: String(cell(d, r)) }, rows: [r] });
      if (ch.log && !(x > 0)) return refuse('values_not_above_zero', { detail: { column: name(y), value: String(v) }, rows: [r] });
      const k = unitKey(r);
      if (!units.has(k)) units.set(k, { first: r, t: [], v: [] });
      const u = units.get(k);
      for (const j of keep) if (norm(cell(j, r)) !== norm(cell(j, u.first))) return refuse('unit_spans_several_levels', { detail: { column: name(j), unit: norm(cell(where.id, r)) }, rows: [r] });
      u.t.push(t); u.v.push(ch.log ? Math.log(x) : x);
    }
    /* calendar dates are read in ms: as days from the first, so the rate is per day */
    const allT = [...units.values()].flatMap(u => u.t), calendar = allT.some(t => Math.abs(t) > 1e9) && cols[d].cells.some(v => !blank(v) && Number.isNaN(num(v)));
    const used = [], dropped = [];
    for (const [k, u] of units) {
      const t = calendar ? u.t.map(x => x / 864e5) : u.t;
      if (new Set(t).size < 2) { dropped.push(k); continue; }
      const tm = t.reduce((p, q) => p + q, 0) / t.length, vm = u.v.reduce((p, q) => p + q, 0) / u.v.length;
      let sxy = 0, sxx = 0; t.forEach((x, i) => { sxy += (x - tm) * (u.v[i] - vm); sxx += (x - tm) * (x - tm); });
      used.push({ r: u.first, slope: sxy / sxx, n: t.length });
    }
    if (!used.length) return refuse('design_not_mapped', { detail: { what: 'no_unit_with_two_times' } });
    const out = keep.map(j => ({ name: cols[j].name, cells: used.map(q => cell(j, q.r)) }));
    const tu = (() => { const m = /\(([^)]+)\)\s*$/.exec(name(d)); return m ? m[1].trim() : calendar ? 'day' : name(d).replace(/\s*\([^)]*\)\s*$/, '').toLowerCase() || 'unit of time'; })();
    const mu = (() => { const m = /\(([^)]+)\)\s*$/.exec(name(y)); return m ? m[1].trim() : L.cols[y].unit || ''; })(), base = name(y).replace(/\s*\([^)]*\)\s*$/, '');
    out.push({ name: base, cells: used.map(q => String(q.slope)) });
    const labOf = j => ({ role: L.cols[j].role, compare: L.cols[j].compare, unit: L.cols[j].unit, sort: L.cols[j].sort, order: L.cols[j].order });
    const S = L.sheet, labels = { cols: keep.map(labOf).concat({ role: 'measure', sort: 'number' }), sheet: { layout: 'long', differs: S.differs, paired: S.paired, readings: 'one', together: S.together, reached: S.reached, times: S.times, startRepeat: S.startRepeat, conduct: S.conduct } };
    const run = build({ cols: out, labels, chosen: Object.assign({}, ch, { slope: false }), options: Object.assign({}, o, { measure: base }), engine: a.engine });
    if (!run || run.ok !== true) return run;
    const ns = used.map(q => q.n);
    if (Math.max(...ns) > 2 * Math.min(...ns)) run.warnings = (run.warnings || []).concat('unit_readings_differ');
    run.rate = { of: base, unit: mu, time: tu, log: !!ch.log, readings: ns.reduce((p, q) => p + q, 0), read: [...units.values()].reduce((p, u) => p + u.t.length, 0), units: used.length, dropped: dropped.length, skipped,
      /* each one left out, by its first row (the report names it: report-page.js inputs) */
      left: dropped.map(k => ({ id: norm(cell(where.id, units.get(k).first)), row: units.get(k).first })),
      /* every rate (a log rate, or mg per day from readings typed to 2 places): the places that give the typical rate 3 significant figures, so an
         estimate and its CI limits read apart (0.0158 (0.0120 to 0.0196), never 0.02 (0.01 to 0.02)); the pages show at least the measure's own places */
      decimals: (() => { const a = used.map(q => Math.abs(q.slope)).filter(v => v > 0).sort((p, q) => p - q), m = a.length ? a[Math.floor(a.length / 2)] : 0;
        return m > 0 ? Math.min(8, Math.max(0, 2 - Math.floor(Math.log10(m)))) : null; })() };
    /* the ledger is of the units entered on this sheet, not of the rates: a unit with fewer than 2 distinct times, or none of whose readings
       was read, is entered and left out (incomplete; excluded or blank), each once */
    if (isRec(run.ledger) && !run.ledger.error) {
      const Lg = run.ledger, gName = r => (where.group >= 0 && !blank(cell(where.group, r)) ? norm(cell(where.group, r)) : '');
      const extra = dropped.map(k => ({ id: norm(cell(where.id, units.get(k).first)), group: gName(units.get(k).first), rows: [units.get(k).first], reason: 'incomplete', reasons: ['incomplete'], text: '', code: 'fewer_than_2_times', on: [] }))
        .concat([...skips].filter(([k]) => !units.has(k)).map(([, q]) => ({ id: norm(cell(where.id, q.first)), group: gName(q.first), rows: q.rows.slice(), reason: q.why, reasons: [q.why], text: q.text, on: [] })));
      for (const u of extra) {
        Lg.entered++; Lg.omitted.total++; Lg.omitted[u.reason]++; Lg.omittedUnits.push(u);
        const g = (Lg.perGroup || []).find(x => x.name === u.group);
        if (g) { g.entered++; if (u.reason === 'excluded') g.excluded++; else g.missing++; }
      }
      Lg.rate = true;
    }
    return run;
  }
  /* No replication, no test (Hurlbert 1984; ARRIVE 2.0 item 8): where groups are compared and a group holds fewer
     than 2 units (ones, holders, or rooms when the room is the unit), nothing is handed to any test, so neither the
     planned test nor a check run beside it can give a P value. One group alone (a test of one sample) is not this. */
  function replicated(run) {
    if (!run || run.ok !== true || !Array.isArray(run.input) || run.input.length < 2 || !run.input.every(g => isRec(g) && Array.isArray(g.values))) return run;
    for (const g of run.input) {
      const units = Array.isArray(g.holders) && g.holders.length === g.values.length ? new Set(g.holders.map(String)).size : g.values.length;
      if (units < 2) return refuse('fewer_than_2_units_per_group', { detail: { group: String(g.name), units, level: run.unit && run.unit.level } });
    }
    return run;
  }
  /* a category read on several dates, compared between groups: how fast it changes (catslope; job survival extras, 5 Dec 2026). One row per
     reading: the one's code, its group, the date (a number as typed, or calendar dates read as days from the first) and the category. The
     model takes the subject (or the holder, when shared) as its cluster, so every reading is passed and none averaged. A code is passed as typed:
     the same code in two groups is refused by the engine (subject_in_two_groups), never read as one unit nor split by guess (science check, 5 Dec 2026) */
  function catSlope(cols, L, ch, o, where) {
    const X = sheetOf(cols, L, where), y = where.measure;
    for (const [what, j] of [['id', where.id], ['given', where.group], ['date', where.date]]) if (j < 0) return refuse('label_missing', { detail: what });
    const U = unitOf(L, where, ch, X.notes, X.warnings); if (U.ok === false) return U;
    const held = U.level !== 'one', cluster = held || !!ch.cluster, hcol = held ? U.ucol : where.holder;
    if (cluster && hcol < 0) return refuse('label_missing', { detail: 'holder' });
    if (cluster && !held) { const w = X.warnings.indexOf('holders_shared_not_modelled'); if (w >= 0) X.warnings.splice(w, 1); }   // the holder is in the model as the cluster
    const recs = [];
    for (let r = 0; r < X.rows; r++) {
      const u = X.cell(where.id, r), g = X.cell(where.group, r), v = X.cell(y, r), dt = X.cell(where.date, r), h = cluster ? X.cell(hcol, r) : 'x';
      if ([u, g, v, dt].every(blank)) continue;
      const m = X.marked(r, y);
      if (m) { X.leave(m.why ? String(m.why) : 'left_out', r); continue; }
      if (blank(g)) { X.leave('no_group', r); continue; }
      if (blank(u)) { X.leave('no_id', r); continue; }
      if (blank(h)) { X.leave('no_holder', r); continue; }
      if (blank(v)) { X.leave(X.blankWhy(r, y), r); continue; }
      const d = when(dt);
      if (!Number.isFinite(d)) { X.leave('no_date', r); continue; }
      recs.push({ r, u: norm(u), g: norm(g), v: norm(v), h: norm(h), d, typed: !Number.isNaN(num(dt)) });
    }
    /* numbers as typed, or every date a calendar date (days from the first); a mix cannot be put on one scale */
    const typed = recs.filter(q => q.typed).length;
    if (typed && typed < recs.length) { const q = recs.find(z => !z.typed); return X.bad('values_not_numbers', where.date, q.r, X.cell(where.date, q.r)); }
    const first = recs.length ? Math.min(...recs.map(q => q.d)) : 0, at = q => (typed ? q.d : Math.round((q.d - first) / 864e5 * 1e6) / 1e6);
    const sides = plan(o, [...new Set(recs.map(q => q.g))]); if (!sides) return refuse('order_not_the_groups');
    const input = { group: recs.map(q => q.g), time: recs.map(at), outcome: recs.map(q => q.v), subject: recs.map(q => q.u) };
    const options = { group: 'group', time: 'time', outcome: 'outcome', subject: 'subject', control: o.control !== undefined && o.control !== null && o.control !== '' ? norm(o.control) : sides[0] };
    if (cluster) { input.holder = recs.map(q => q.h); options.holder = 'holder'; }
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const unit = { level: cluster ? 'holder' : 'one', column: X.name(cluster ? hcol : where.id), n: new Set(recs.map(q => (cluster ? q.h : q.u))).size, rows: recs.length };
    return done(X, X.run('catslope', input, options, unit, { group: where.group, measure: y, id: where.id, unit: cluster ? hcol : where.id, date: where.date,
      names: [X.name(where.group), X.name(where.date)], holderName: cluster ? X.name(hcol) : '' }));
  }
  /* a yes or no from units that share holders, chosen as a share of yes per holder, where the design has a clustered model (Welch, Welch ANOVA,
     the additive model; job dead-paths-e2, two science checks, 6 Dec 2026): every row to the engine's GEE logistic model (engine id clustered:
     exchangeable, Mancl-DeRouen, t on G - p), the holder the cluster, each thing allowed for a main effect (the additive model only) */
  function shareGee(cols, L, ch, o, where) {
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    const X0 = sheetOf(cols, L, where), U = unitOf(L, where, ch, X0.notes, X0.warnings); if (U.ok === false) return U;
    const hcol = U.level !== 'one' ? U.ucol : where.holder;
    if (hcol < 0) return refuse('label_missing', { detail: 'holder' });
    const blocks = blockCols(L, where);
    if (blocks.length && ch.id !== 'additive') return refuse('design_not_mapped', { detail: { what: 'allowing_for_something_with_this_test', id: ch.id } });
    if (ch.id === 'additive' && !blocks.length) return refuse('labels_and_choice_disagree', { detail: { missing: 'column_to_allow_for', found: 0, needed: 1 } });
    const R = readRows(cols, L, ch, where, { design: [{ key: 'factor', col: where.group }, { key: 'holder', col: hcol }].concat(blocks.map((j, i) => ({ key: 'block' + (i + 1), col: j }))), values: [{ key: 'y', col: where.measure, kind: 'yn' }], given: 'factor' });
    if (R.ok === false) return R;
    const X = R.X, sides0 = plan(o, [...new Set(R.recs.map(q => q.d.factor))]); if (!sides0) return refuse('order_not_the_groups');
    /* each group against the control: the engine compares each with the first, so the control goes first */
    const ctl = o.control !== undefined && o.control !== null && o.control !== '' ? norm(o.control) : null;
    if (ctl !== null && !sides0.includes(ctl)) return refuse('control_not_a_group', { detail: { control: String(o.control) } });
    const sides = ctl === null ? sides0 : [ctl].concat(sides0.filter(n => n !== ctl));
    { const w = X.warnings.indexOf('holders_shared_not_modelled'); if (w >= 0) X.warnings.splice(w, 1); }   // the holder is in the model as the cluster
    /* the holder's label read within the group when one label is used in two groups (rule 1a), as the other doors of the holder do */
    const seen = new Map(); let reused = false;
    for (const q of R.recs) { if (seen.has(q.d.holder) && seen.get(q.d.holder) !== q.d.factor) reused = true; seen.set(q.d.holder, q.d.factor); }
    const hold = q => (reused ? q.d.holder + ' (' + q.d.factor + ')' : q.d.holder);
    if (reused && !X.notes.some(n => n.code === 'holder_labels_read_within_groups')) X.notes.push({ code: 'holder_labels_read_within_groups' });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const input = { groups: sides, rows: R.recs.map(q => ({ group: q.d.factor, holder: hold(q), value: q.v.y })) };
    if (blocks.length) input.blocks = blocks.map((j, i) => ({ name: X.name(j), values: R.recs.map(q => q.d['block' + (i + 1)]) }));
    const unit = { level: 'holder', column: X.name(hcol), n: new Set(R.recs.map(hold)).size, rows: R.recs.length };
    /* three or more groups and no control named: every pair, Holm-adjusted (the plan's count; families/clusteredyn.js planCompares) */
    return done(X, X.run('clustered', input, Object.assign({ outcome: 'binary' }, sides.length > 2 && ctl === null ? { pairs: 'all' } : {}, o.sesoi !== undefined && o.sesoi !== null ? { sesoi: o.sesoi } : {}), unit,
      { group: where.group, measure: where.measure, id: where.id, unit: hcol, names: [X.name(where.group)], holderName: X.name(hcol), blocks: blocks.map(j => X.name(j)), planned: ch.id }));
  }
  /* The nested t-test and nested one-way ANOVA (job stats-g2-s2, 10 Dec 2026; row 2.9): every row to the engine's mixed model of holders (engine id
     holders: the group fixed, a random intercept per holder, REML, Kenward-Roger; with two groups and holder counts that differ, Welch's t on the holder
     means beside it and the larger P), the holder named by the labels. The holders are the unit: unit.n counts them, unit.rows the rows read. A holder's
     label is read within its group when one label is used in two groups and the thing compared reached the whole holder (rule 1a). */
  const NESTED = ['nestedt', 'nestedanova'];
  function nestedFamily(cols, L, ch, o, where) {
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    const X0 = sheetOf(cols, L, where), U = unitOf(L, where, ch, X0.notes, X0.warnings); if (U.ok === false) return U;
    const hcol = U.level === 'holder' ? U.ucol : where.holder;
    if (hcol < 0) return refuse('label_missing', { detail: 'holder' });
    if (blockCols(L, where).length) return refuse('design_not_mapped', { detail: { what: 'allowing_for_something_with_this_test', id: ch.id } });
    const R = readRows(cols, L, ch, where, { design: [{ key: 'factor', col: where.group }, { key: 'holder', col: hcol }], values: [{ key: 'y', col: where.measure, kind: 'number' }] });
    if (R.ok === false) return R;
    const X = R.X, sides0 = plan(o, [...new Set(R.recs.map(q => q.d.factor))]); if (!sides0) return refuse('order_not_the_groups');
    const ctl = o.control !== undefined && o.control !== null && o.control !== '' ? norm(o.control) : null;
    if (ctl !== null && !sides0.includes(ctl)) return refuse('control_not_a_group', { detail: { control: String(o.control) } });
    { const w = X.warnings.indexOf('holders_shared_not_modelled'); if (w >= 0) X.warnings.splice(w, 1); }   // the holder is in the model
    const seen = new Map(); let reused = false;
    if (U.level === 'holder') for (const q of R.recs) { if (seen.has(q.d.holder) && seen.get(q.d.holder) !== q.d.factor) reused = true; seen.set(q.d.holder, q.d.factor); }
    const hold = q => (reused ? q.d.holder + ' (' + q.d.factor + ')' : q.d.holder);
    if (reused && !X.notes.some(n => n.code === 'holder_labels_read_within_groups')) X.notes.push({ code: 'holder_labels_read_within_groups' });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const data = { y: R.recs.map(q => q.v.y), g: R.recs.map(q => q.d.factor), h: R.recs.map(hold) };
    const unit = { level: 'holder', column: X.name(hcol), n: new Set(data.h).size, rows: R.recs.length };
    const options = Object.assign({ order: sides0.slice() }, ctl !== null && sides0.length > 2 ? { control: ctl } : {}, o.sesoi !== undefined && o.sesoi !== null ? { sesoi: o.sesoi } : {});
    return done(X, X.run(ch.id, { groups: sides0.slice(), data }, options, unit, { group: where.group, measure: where.measure, id: where.id, unit: hcol, holderName: X.name(hcol) }));
  }
  /* Block designs (job stats-g3-s1, 10 Dec 2026; rows 3.6 to 3.9): rcbd, latin_square, split_plot, strip_plot. The group column is the treatment
     (the whole-plot factor of a split plot, the horizontal factor of a strip plot); the other parts of the design are the columns picked on the
     "You chose" page (families/blocks.js screen), kept on the plan's choice by their names: designBlock, designRow, designCol, designFactor2, and
     designRandom (true: the blocks, or the rows and columns, as random effects; rcbd and latin_square). The plot (one cell of the design) is the unit:
     unit.n counts plots, unit.rows the rows read; several rows of one plot go to the engine with duplicates 'average' (each plot's mean, said). */
  const DESIGNS = { rcbd: ['designBlock'], latin_square: ['designRow', 'designCol'], split_plot: ['designBlock', 'designFactor2'], strip_plot: ['designBlock', 'designFactor2'] };
  function designFamily(cols, L, ch, o, where) {
    const id = String(ch.id), need = DESIGNS[id];
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    const at = n => { const t = typeof n === 'string' ? norm(n) : ''; return t ? cols.findIndex(c => norm(c.name === undefined || c.name === null ? '' : c.name) === t) : -1; };
    const js = need.map(k => at(ch[k]));
    if (js.some(j => j < 0)) return refuse('design_roles_missing', { detail: { roles: need.filter((k, i) => js[i] < 0) } });
    const all = [where.group, where.measure].concat(js);
    if (new Set(all).size !== all.length) return refuse('design_roles_repeat');
    const keys = need.map(k => k.slice(6).toLowerCase());   /* block, row, col, factor2 */
    const R = readRows(cols, L, ch, where, { design: [{ key: 'trt', col: where.group }].concat(js.map((j, i) => ({ key: keys[i], col: j }))), values: [{ key: 'y', col: where.measure, kind: 'number' }] });
    if (R.ok === false) return R;
    const X = R.X, sides0 = plan(o, [...new Set(R.recs.map(q => q.d.trt))]); if (!sides0) return refuse('order_not_the_groups');
    const inPlot = id === 'latin_square' ? ['row', 'col'] : id === 'rcbd' ? ['block', 'trt'] : ['block', 'trt', 'factor2'];
    const plotOf = q => inPlot.map(k => q.d[k]).join(' \u00b7 ');
    const col = f => R.recs.map(f), y = col(q => q.v.y), trt = col(q => q.d.trt), plots = col(plotOf), repeats = new Set(plots).size < plots.length;
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    /* designRandom is this test's own only when its box set it (designRandomOf; a file from before G3-S4 names none): never one carried from another test (job stats-g3-s4 decision c) */
    const random = ch.designRandom === true && (id === 'rcbd' || id === 'latin_square') && (ch.designRandomOf === undefined || ch.designRandomOf === id), options = random ? { random: true } : {};
    let data;
    /* the plot is always stated as the unit (fix round 1: random blocks with no unit stated gave the engine's unit_not_stated caution) */
    if (id === 'rcbd') { data = { y, block: col(q => q.d.block), trt }; Object.assign(options, { unit: ['block', 'trt'], duplicates: repeats ? 'average' : 'refuse' }); }
    else if (id === 'latin_square') { data = { y, row: col(q => q.d.row), col: col(q => q.d.col), trt }; Object.assign(options, { unit: ['row', 'col'], duplicates: repeats ? 'average' : 'refuse' }); }
    else if (id === 'split_plot') { data = { y, block: col(q => q.d.block), whole: trt, sub: col(q => q.d.factor2) }; if (repeats) options.duplicates = 'average'; }
    else { data = { model: { response: 'y', block: 'block', horizontal: 'trt', vertical: 'factor2', unit: ['block', 'trt', 'factor2'] }, data: { y, block: col(q => q.d.block), trt, factor2: col(q => q.d.factor2) } }; if (repeats) options.duplicates = 'average'; }
    const design = Object.fromEntries([['trt', X.name(where.group)]].concat(keys.map((k, i) => [k, X.name(js[i])])));
    /* the levels of each part, for n in each stratum (whole plots r x a, subplots r x a x b; strips r x a and r x b; fix round 1) */
    const counts = Object.fromEntries(['trt'].concat(keys).map(k => [k, new Set(R.recs.map(q => q.d[k])).size]));
    const unit = { level: 'one', column: null, n: new Set(plots).size, rows: R.recs.length, plot: true, design, counts };
    /* the block and the second factor of each value, given apart so the figure never reads them out of the plot's name (polish, job stats-g3-s1) */
    const parts = keys.includes('factor2') ? { block: col(q => q.d.block), f2: col(q => q.d.factor2) } : {};
    return done(X, X.run(id, Object.assign({ groups: sides0.slice(), data, y, trt, plots }, parts), options, unit, { group: where.group, measure: where.measure, id: where.id, unit: -1 }));
  }
  /* Trials of many entries (job stats-g3-s4, 10 Dec 2026; rows 3.15, 3.16, 3.26; families/trials.js). The group column is the entry; the other parts
     are the columns picked on the "You chose" page, kept on the plan's choice by name: designBlock, designRep, designEnv (each [key, needed]),
     designRandom (incomplete blocks: false for fixed blocks; random otherwise) and designBetter ('lower' or 'higher', WAASBY). The plot is the unit:
     the sheet's id column names it when there is one, else the entry in its block, replicate and site, else each row. Several rows of one plot are
     averaged by the heritability door (its plot column); every other door takes one row per plot and refuses more (design_repeated). */
  const TRIALS = {
    incomplete_block_analysis: [['designBlock', true], ['designRep', false]], augmented_analysis: [['designBlock', true]],
    heritability: [['designBlock', true], ['designRep', false], ['designEnv', false]],   /* the block not needed once the one-way layout is chosen (designOneWay; job stats-g3-s4 decision b) */
    finlay_wilkinson: [['designEnv', true]], stability_statistics: [['designEnv', true]], gge_biplot: [['designEnv', true]],
    ammi: [['designEnv', true], ['designRep', false]], waasb: [['designEnv', true], ['designRep', false]],
  };
  const TRIAL_KEY = { designBlock: 'block', designRep: 'rep', designEnv: 'env' };
  function trialFamily(cols, L, ch, o, where) {
    const id = String(ch.id), roles = TRIALS[id];
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    const at = n => { const t = typeof n === 'string' ? norm(n) : ''; return t ? cols.findIndex(c => norm(c.name === undefined || c.name === null ? '' : c.name) === t) : -1; };
    /* heritability with no block or replicate column: a one-way layout, the plots of each entry its replicates, only when chosen on purpose (decision b),
       so the list never offers it for any comparison of groups */
    const oneWay = id === 'heritability' && ch.designOneWay === true;
    const asked = roles.map(([k, need]) => ({ k, need: need && !(oneWay && k === 'designBlock'), named: typeof ch[k] === 'string' && ch[k] !== '', j: -1 }));
    asked.forEach(q => { q.j = q.named ? at(ch[q.k]) : -1; });
    const lost = asked.filter(q => (q.need || q.named) && q.j < 0);
    if (lost.length) return refuse('design_roles_missing', { detail: { roles: lost.map(q => q.k) } });
    const used = asked.filter(q => q.j >= 0), all = [where.group, where.measure].concat(used.map(q => q.j));
    if (new Set(all).size !== all.length) return refuse('design_roles_repeat');
    const keys = used.map(q => TRIAL_KEY[q.k]), has = k => keys.includes(k);
    const R = readRows(cols, L, ch, where, { design: [{ key: 'trt', col: where.group }].concat(used.map((q, i) => ({ key: keys[i], col: q.j }))), values: [{ key: 'y', col: where.measure, kind: 'number' }] });
    if (R.ok === false) return R;
    const X = R.X, sides0 = plan(o, [...new Set(R.recs.map(q => q.d.trt))]); if (!sides0) return refuse('order_not_the_groups');
    const col = f => R.recs.map(f), part = k => col(q => q.d[k]), y = col(q => q.v.y), trt = part('trt');
    const inPlot = ['trt'].concat(['env', 'rep', 'block'].filter(has)), byRow = !has('block') && !has('rep');
    const plots = R.recs.map(q => (where.id >= 0 ? 'id ' + norm(X.cell(where.id, q.r)) : byRow ? 'row ' + (q.r + 1) : inPlot.map(k => q.d[k]).join(' · ')));
    /* blocks nest in their replicate and site; an entry with two plots in one block means the blocks are numbered within each replicate and the
       replicate column was not chosen (fix round 1, finding 1): refused, never merged. The plots are told apart by the plot code, else by row. */
    if (has('block') && (id === 'incomplete_block_analysis' || id === 'heritability')) {
      const seen = new Map();
      for (const q of R.recs) {
        const k = ['env', 'rep', 'block'].filter(has).map(t => q.d[t]).concat([q.d.trt]).join('\u0001'), p = where.id >= 0 ? norm(X.cell(where.id, q.r)) : q.r;
        if (!seen.has(k)) seen.set(k, p); else if (seen.get(k) !== p) return refuse('trial_blocks_nested');
      }
    }
    if (id !== 'heritability' && new Set(plots).size < plots.length) return refuse('design_repeated');
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    let data, options = {};
    if (id === 'incomplete_block_analysis') { data = Object.assign({ y, treatment: trt, block: part('block') }, has('rep') ? { replicate: part('rep') } : {}); options = { blocks: ch.designRandom === false && ch.designRandomOf === id ? 'fixed' : 'random' }; }
    else if (id === 'augmented_analysis') data = { y, treatment: trt, block: part('block') };
    else if (id === 'heritability') {
      /* the random terms besides the entries: sites and entry x site, replicates, then blocks (within replicates and sites when chosen); the plot is stated, so the
         engine averages the rows of a plot and never assumes a row is a plot */
      const random = [];
      data = { y, G: trt, P: plots };
      if (has('env')) { data.E = part('env'); random.push('E', 'G:E'); }
      if (has('rep')) { data.R = part('rep'); random.push(has('env') ? 'E:R' : 'R'); }
      if (has('block')) { data.B = part('block'); random.push((has('env') ? 'E:' : '') + (has('rep') ? 'R:' : '') + 'B'); }
      options = { response: 'y', genotype: 'G', random, plot: 'P' };
    } else {
      data = Object.assign({ genotype: trt, environment: part('env'), y }, has('rep') ? { replicate: part('rep') } : {});
      if (id === 'waasb') options = { higherIsBetter: ch.designBetter !== 'lower' };
    }
    const design = Object.fromEntries([['trt', X.name(where.group)]].concat(used.map((q, i) => [keys[i], X.name(q.j)])));
    /* n in each stratum: entries, sites, replicates (within sites), blocks (within their replicate or site), plots */
    const distinct = f => new Set(R.recs.map(f)).size;
    const counts = { trt: distinct(q => q.d.trt) };
    if (has('env')) counts.env = distinct(q => q.d.env);
    if (has('rep')) counts.rep = has('env') ? distinct(q => q.d.env + '\u0001' + q.d.rep) : distinct(q => q.d.rep);
    if (has('block')) counts.block = distinct(q => ['env', 'rep'].filter(has).map(k => q.d[k]).concat([q.d.block]).join('\u0001'));
    const unit = { level: 'one', column: null, n: new Set(plots).size, rows: R.recs.length, plot: true, design, counts };
    return done(X, X.run(id, { groups: sides0.slice(), data, y, trt, plots }, options, unit, { group: where.group, measure: where.measure, id: where.id, unit: -1 }));
  }
  /* Layouts of trials of many entries (job stats-g3-s4 phase 2, 10 Dec 2026; rows 3.15 and 3.26; families/trialplan.js). Nothing is measured: the
     names in the column picked as the entries (designEntries; augmented_design: the new entries) and, for augmented_design, the checks (designChecks),
     each name once in sheet order, rows marked left out and blank cells skipped. alpha_design: designBlockSize (plots in each block; default the
     largest k that splits the entries into equal blocks, k <= v / k) and designReplicates (2 to 10, default 2). augmented_design: designBlockCount
     (2 to 200, no more than the new entries) and 2 to 50 checks, so the error has degrees of freedom. unit.n counts the rows read, as freeRun. */
  const PLAN_FREE = ['alpha_design', 'augmented_design'];
  function planRun(cols, L, ch) {
    const id = String(ch.id), [je] = pickedCols(cols, [ch.designEntries]), [jc] = id === 'augmented_design' ? pickedCols(cols, [ch.designChecks]) : [-1];
    if (je === undefined || je < 0) return refuse('plan_entries_missing');
    if (id === 'augmented_design' && (jc === undefined || jc < 0)) return refuse('plan_checks_missing');
    if (je === jc) return refuse('plan_columns_repeat');
    const js = id === 'augmented_design' ? [je, jc] : [je], { X, recs } = freeRows(cols, L, js, false);
    /* each name once, a Set beside the list; collecting stops at 5,001 names, so the 5,000 cap refuses early (fix round 1, finding 2) */
    const names = i => { const out = [], seen = new Set(); for (const q of recs) { const v = q.v[i]; if (v !== '' && !seen.has(v)) { seen.add(v); out.push(v); if (out.length > 5000) break; } } return out; };
    const entries = names(0), checks = id === 'augmented_design' ? names(1) : [], v = entries.length, colName = j => X.name(j);
    const design = { factors: js.map(colName), entries, checks, entriesCol: colName(je), checksCol: jc >= 0 ? colName(jc) : '' };
    const unit = { level: 'one', column: null, n: recs.length, rows: recs.length, plot: true, design };
    const at = { group: -1, measure: -1, id: -1, unit: -1 };
    if (id === 'alpha_design') {
      if (v < 4) return refuse('plan_too_few_entries', { detail: { entries: v } });
      if (v > 5000) return refuse('plan_too_many_entries', { detail: { entries: v } });
      const sizes = []; for (let k = 2; k <= 100 && k * k <= v; k++) if (v % k === 0) sizes.push(k);
      if (!sizes.length) return refuse('plan_no_block_size', { detail: { entries: v } });
      const k = sizes.includes(ch.designBlockSize) ? ch.designBlockSize : sizes[sizes.length - 1];
      const r = Number.isInteger(ch.designReplicates) && ch.designReplicates >= 2 && ch.designReplicates <= 10 ? ch.designReplicates : 2;
      Object.assign(design, { k, r });
      return done(X, X.run(id, { entries, k, r }, {}, unit, at));
    }
    if (checks.length < 2) return refuse('plan_too_few_checks', { detail: { checks: checks.length } });
    if (checks.length > 50) return refuse('plan_too_many_checks', { detail: { checks: checks.length } });
    if (v > 5000) return refuse('plan_too_many_entries', { detail: { entries: v } });
    if (checks.some(c => entries.includes(c))) return refuse('plan_check_is_entry');
    if (entries.concat(checks).some(n => n.length > 100)) return refuse('plan_name_too_long');
    const b = ch.designBlockCount;
    if (b === undefined || b === null || b === '') return refuse('plan_blocks_missing');
    if (!(Number.isInteger(b) && b >= 2 && b <= 200 && b <= v)) return refuse('plan_blocks_bad', { detail: { blocks: b, entries: v } });
    design.blocks = b;
    return done(X, X.run(id, { entries, checks, blocks: b }, {}, unit, at));
  }
  /* Designed experiments (job stats-g3-s2, 10 Dec 2026; rows 3.11, 3.12, 3.13, 3.23; families/doe.js): factorial_effects, lenth, fractional_factorial,
     plackett_burman, response_surface. The factors are the columns picked on the "You chose" page, kept on the plan's choice by name (designFactors,
     in the sheet's order; designOrder 1 or 2 for a response surface). One row is one run, the unit: unit.n counts runs. A two-level factor is coded
     -1 and +1: numbers low to high; a known pair of words (low and high, off and on, - and +, ...) in that order; other words by first appearance in
     the sheet, said with the result (unit.design.coding). A response surface takes its factors as numbers, as typed. Factor names go to the engine as
     letters (A, B, ...; x1, x2, ... for a surface), never the sheet's own words, which the engine would refuse. */
  const DOE = ['factorial_effects', 'lenth', 'fractional_factorial', 'plackett_burman', 'response_surface'];
  const DOE_MAX = 8;   /* the factorial and Lenth's method fit every interaction: 2^8 - 1 = 255 effects at most */
  /* a fraction or a Plackett-Burman design fits the main effects only: up to runs - 1 factors (fix round 1); a fraction at most 16, where the engine
     still counts the words of the design (lm/doe.mjs wordsFromDesign), a Plackett-Burman at most 23 (24 runs; letters A to W) */
  const DOE_MOST = { response_surface: 9, fractional_factorial: 16, plackett_burman: 23 };
  const PAIRS = [['low', 'high'], ['lo', 'hi'], ['l', 'h'], ['-', '+'], ['-1', '+1'], ['minus', 'plus'], ['off', 'on'], ['no', 'yes'], ['absent', 'present'], ['without', 'with'], ['min', 'max']];
  const NUMBER = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  function twoLevels(vals) {
    const seen = [...new Set(vals)];
    if (seen.length !== 2) return null;
    if (seen.every(v => NUMBER.test(v))) return Number(seen[0]) === Number(seen[1]) ? null : Number(seen[0]) < Number(seen[1]) ? { low: seen[0], high: seen[1], by: 'number' } : { low: seen[1], high: seen[0], by: 'number' };
    const lo = seen.map(v => v.toLowerCase()), pair = PAIRS.find(([a, b]) => lo.includes(a) && lo.includes(b));
    if (pair) { const i = lo.indexOf(pair[0]); return { low: seen[i], high: seen[1 - i], by: 'words' }; }
    return { low: seen[0], high: seen[1], by: 'order' };
  }
  function doeFamily(cols, L, ch, o, where) {
    const id = String(ch.id), surface = id === 'response_surface', order = ch.designOrder === 1 ? 1 : 2;
    const at = n => { const t = typeof n === 'string' ? norm(n) : ''; return t ? cols.findIndex(c => norm(c.name === undefined || c.name === null ? '' : c.name) === t) : -1; };
    const js = (Array.isArray(ch.designFactors) ? ch.designFactors : []).map(at);
    if (js.length < 2 || js.some(j => j < 0)) return refuse('doe_factors_missing', { detail: { chosen: js.filter(j => j >= 0).length } });
    if (new Set(js).size !== js.length || js.includes(where.measure) || (where.id >= 0 && js.includes(where.id))) return refuse('doe_factors_repeat');
    const most = DOE_MOST[id] || DOE_MAX, mainOnly = id === 'fractional_factorial' || id === 'plackett_burman';
    if (js.length > most) return refuse('doe_too_many_factors', { detail: { factors: js.length, most } });
    const R = readRows(cols, L, ch, where, { design: js.map((j, i) => ({ key: 'f' + i, col: j })), values: [{ key: 'y', col: where.measure, kind: 'number' }] });
    if (R.ok === false) return R;
    const X = R.X;
    if (severalRows(R)) return refuse('doe_runs_repeat', { detail: { column: X.name(R.U.ucol) } });
    if (R.recs.length < 4) return refuse('doe_too_few_runs', { detail: { runs: R.recs.length } });
    if (mainOnly && js.length > R.recs.length - 1) return refuse('doe_too_many_factors', { detail: { factors: js.length, most: R.recs.length - 1 } });
    const names = js.map(j => X.name(j)), coding = [];
    let design;
    if (surface) {
      for (let i = 0; i < js.length; i++) {
        const bad = R.recs.find(q => !NUMBER.test(q.d['f' + i]));
        if (bad) return refuse('doe_levels_not_numbers', { detail: { column: names[i], value: bad.d['f' + i] }, rows: [bad.r] });
        const lv = [...new Set(R.recs.map(q => Number(q.d['f' + i])))].sort((a, b) => a - b);
        if (lv.length < order + 1) return refuse('doe_surface_levels', { detail: { column: names[i], levels: lv.length, needed: order + 1 } });
        coding.push({ name: names[i], letter: 'x' + (i + 1), levels: lv.length, low: lv[0], high: lv[lv.length - 1] });
      }
      design = R.recs.map(q => js.map((j, i) => Number(q.d['f' + i])));
    } else {
      for (let i = 0; i < js.length; i++) {
        const c = twoLevels(R.recs.map(q => q.d['f' + i]));
        if (!c) return refuse('doe_not_two_levels', { detail: { column: names[i], levels: new Set(R.recs.map(q => q.d['f' + i])).size } });
        coding.push({ name: names[i], letter: String.fromCharCode(65 + i), low: c.low, high: c.high, by: c.by });
      }
      design = R.recs.map(q => js.map((j, i) => (q.d['f' + i] === coding[i].high ? 1 : -1)));
    }
    const y = R.recs.map(q => q.v.y), measure = X.name(where.measure);
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const unit = { level: 'one', column: null, n: R.recs.length, rows: R.recs.length, runs: true, design: { factors: names, coding, measure, points: design } };   /* the coded runs: a surface's dots, a fraction's alias chains (families/doe.js) */
    return done(X, X.run(id, { design, y, names, coding, measure }, surface ? { order } : {}, unit, { group: -1, measure: where.measure, id: where.id, unit: R.U.ucol }));
  }
  /* Mixtures, robust parameter design and optimal designs (job stats-g3-s3, 10 Dec 2026; rows 3.14 and 3.21; families/mixture.js).
     mixture_fit: the measurement and the component columns picked on the "You chose" page (designFactors), each row one blend; proportions
       summing to 1, or percentages summing to 100 (divided by 100, said with the result); designModel linear, quadratic (default), special_cubic
       or cubic. The components go to the engine as x1, x2, ...; the run is the unit.
     robust_parameter_design: the control factors (designFactors, numbers as typed) and two or more response columns (designResponses: the
       outer-array settings or repeats of each run); designSnr none (default), larger, smaller or nominal. No measurement column is read.
     d_optimal_design: the factors (designFactors); designCandidates 'grid' (default: every combination of each column's own values) or 'rows'
       (each complete row one candidate); designModel linear, interaction or quadratic (default); designRuns (default p + 5); designCriterion
       D (default), A, I or G. Each factor is coded -1 to +1 over its range (mid-range and half-range kept in unit.design.coding), so the
       efficiencies are on the usual coded scale; seed 1, 10 starts, so the same choices give the same design. */
  const MIX_FREE = ['robust_parameter_design', 'd_optimal_design', 'mixture_process_design', 'dynamic_taguchi'];
  const MIX_MODELS = ['linear', 'quadratic', 'special_cubic', 'cubic'], OPT_MODELS = ['linear', 'interaction', 'quadratic'];
  const choose2 = k => (k * (k - 1)) / 2, choose3 = k => (k * (k - 1) * (k - 2)) / 6;
  const pickedCols = (cols, list) => { const at = n => { const t = typeof n === 'string' ? norm(n) : ''; return t ? cols.findIndex(c => norm(c.name === undefined || c.name === null ? '' : c.name) === t) : -1; };
    return (Array.isArray(list) ? list : []).map(at); };
  function mixFamily(cols, L, ch, o, where) {
    const id = String(ch.id), proc = id === 'mixture_process_fit', js = pickedCols(cols, ch.designFactors), jz = proc ? pickedCols(cols, ch.designProcess) : [];
    const model = (proc ? MIX_MODELS.slice(0, 3) : MIX_MODELS).includes(ch.designModel) ? ch.designModel : 'quadratic', pmodel = ch.designProcessModel === 'interaction' ? 'interaction' : 'main';
    if (js.length < 2 || js.some(j => j < 0)) return refuse('mix_components_missing', { detail: { chosen: js.filter(j => j >= 0).length } });
    if (proc && (jz.length < 1 || jz.some(j => j < 0))) return refuse('mxpf_process_missing');
    const every = js.concat(jz);
    if (new Set(every).size !== every.length || every.includes(where.measure) || (where.id >= 0 && every.includes(where.id))) return refuse('mix_columns_repeat');
    if (js.length > 12) return refuse('mix_too_many', { detail: { factors: js.length, most: 12 } });
    if (jz.length > 6) return refuse('mix_too_many', { detail: { factors: jz.length, most: 6 } });
    if (js.length < 3 && (model === 'special_cubic' || model === 'cubic')) return refuse('mix_model_needs_three');
    if (proc && pmodel === 'interaction' && jz.length < 2) return refuse('mxp_interaction_needs_two');
    const R = readRows(cols, L, ch, where, { design: js.map((j, i) => ({ key: 'f' + i, col: j })).concat(jz.map((j, i) => ({ key: 'z' + i, col: j }))), values: [{ key: 'y', col: where.measure, kind: 'number' }] });
    if (R.ok === false) return R;
    const X = R.X, names = js.map(j => X.name(j)), pnames = jz.map(j => X.name(j));
    if (severalRows(R)) return refuse('doe_runs_repeat', { detail: { column: X.name(R.U.ucol) } });
    const rows = [];
    for (const q of R.recs) {
      const zbad = jz.findIndex((j, i) => !NUMBER.test(q.d['z' + i]));
      if (zbad >= 0) return refuse('mxpf_process_not_numbers', { detail: { column: pnames[zbad], value: q.d['z' + zbad] }, rows: [q.r] });
      const v = js.map((j, i) => q.d['f' + i]), bad = v.findIndex(t => !NUMBER.test(t));
      if (bad >= 0) return refuse('mix_not_numbers', { detail: { column: names[bad], value: v[bad] }, rows: [q.r] });
      const x = v.map(Number), neg = x.findIndex(t => t < 0);
      if (neg >= 0) return refuse('mix_negative', { detail: { column: names[neg], value: v[neg] }, rows: [q.r] });
      rows.push(x);
    }
    const sums = rows.map(x => x.reduce((a, b) => a + b, 0));
    const sc = mixScale(sums), scale = sc.scale;
    if (sc.empty) return refuse('no_values');   /* no rows to judge (round 2 hardening) */
    if (!scale) return refuse('mix_not_proportions', { detail: { sum: String(Number(sums[sc.bad].toPrecision(6))), target: sc.target, mixed: sc.mixed }, rows: [R.recs[sc.bad].r] });
    const k = js.length, pm = k + (model === 'linear' ? 0 : choose2(k)) + (model === 'cubic' ? choose2(k) : 0) + (model === 'special_cubic' || model === 'cubic' ? choose3(k) : 0);
    const p = proc ? pm * (1 + jz.length + (pmodel === 'interaction' ? choose2(jz.length) : 0)) : pm;
    if (R.recs.length <= p) return refuse('mix_too_few_runs', { detail: { runs: R.recs.length, needed: p + 1 } });
    const P = rows.map(x => x.map(t => t / scale)), x = {};
    names.forEach((n, i) => { x['x' + (i + 1)] = P.map(r => r[i]); });
    const components = names.map((n, i) => ({ name: n, letter: 'x' + (i + 1), low: Math.min(...P.map(r => r[i])), high: Math.max(...P.map(r => r[i])) }));
    const y = R.recs.map(q => q.v.y), measure = X.name(where.measure);
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    if (proc) {
      const z = {}, process = pnames.map((n, i) => { const v = R.recs.map(q => Number(q.d['z' + i])); z['z' + (i + 1)] = v; return { name: n, letter: 'z' + (i + 1), low: Math.min(...v), high: Math.max(...v), levels: new Set(v).size }; });
      const unit = { level: 'one', column: null, n: R.recs.length, rows: R.recs.length, runs: true, design: { factors: names, components, process, measure, model, processModel: pmodel, terms: p, percent: scale === 100, points: P } };
      return done(X, X.run(id, { x, z, y, names, measure }, { mixtureModel: model, processModel: pmodel }, unit, { group: -1, measure: where.measure, id: where.id, unit: R.U.ucol }));
    }
    const unit = { level: 'one', column: null, n: R.recs.length, rows: R.recs.length, runs: true, design: { factors: names, components, measure, model, percent: scale === 100, points: P } };
    return done(X, X.run(id, { x, y, names, measure }, { model }, unit, { group: -1, measure: where.measure, id: where.id, unit: R.U.ucol }));
  }
  /* the scale of a mixture's rows (job stats-g3-s3 fix round 1): the target is 100 when most rows sum near 100 (within 10), else 1;
     each row must then sum to it (to 1e-4 or 1e-6), and the first row that does not is named. Rows near 1 and others near 100 at once
     are a sheet in two scales (mixed). -> { scale: 1 | 100 } or { scale: 0, bad: row index, target, mixed } */
  function mixScale(sums) {
    if (!sums.length) return { scale: 0, bad: -1, target: 1, mixed: false, empty: true };
    const n100 = sums.filter(t => Math.abs(t - 100) <= 10).length, n1 = sums.filter(t => Math.abs(t - 1) <= 0.1).length;
    const target = n100 > n1 ? 100 : 1, tol = target === 100 ? 1e-4 : 1e-6;
    if (n100 && n1) { const bad = sums.findIndex(t => Math.abs(t - (target === 100 ? 1 : 100)) <= (target === 100 ? 0.1 : 10)); return { scale: 0, bad, target, mixed: true }; }
    const bad = sums.findIndex(t => !(Math.abs(t - target) <= tol));
    return bad < 0 ? { scale: target } : { scale: 0, bad, target, mixed: false };
  }
  /* the rows of the picked columns, with no measurement column: a row marked left out, or with a picked cell blank, is left out and counted */
  function freeRows(cols, L, js, need) {
    const X = sheetOf(cols, L, { id: -1 }), recs = [], blankish = v => blank(v) || (typeof v === 'string' && MISSING_TEXT.test(v.trim()));
    for (let r = 0; r < X.rows; r++) {
      const v = js.map(j => cols[j].cells[r]);
      if (v.every(blankish)) continue;
      const m = js.map(j => X.marked(r, j)).find(Boolean);
      if (m) { X.leave(m.why ? String(m.why) : 'left_out', r); continue; }
      if (need && v.some(blankish)) { X.leave('incomplete', r); continue; }
      recs.push({ r, v: v.map(t => (blankish(t) ? '' : norm(t))) });
    }
    return { X, recs };
  }
  function freeRun(cols, L, ch) {
    const id = String(ch.id), js = pickedCols(cols, ch.designFactors);
    if (id === 'mixture_process_design') return mixProcDesign(cols, L, ch, js);
    if (id === 'dynamic_taguchi') return dynamicRun(cols, L, ch, js);
    if (id === 'robust_parameter_design') {
      const ks = pickedCols(cols, ch.designResponses);
      if (js.length < 1 || js.some(j => j < 0)) return refuse('rpd_factors_missing');
      if (ks.length < 2 || ks.some(j => j < 0)) return refuse('rpd_responses_missing', { detail: { chosen: ks.filter(j => j >= 0).length } });
      const all = js.concat(ks);
      if (new Set(all).size !== all.length) return refuse('mix_columns_repeat');
      if (js.length > 26) return refuse('mix_too_many', { detail: { factors: js.length, most: 26 } });
      const { X, recs } = freeRows(cols, L, all, true), names = js.map(j => X.name(j)), resp = ks.map(j => X.name(j));
      for (const q of recs) for (let i = 0; i < all.length; i++) if (!NUMBER.test(q.v[i])) return refuse(i < js.length ? 'rpd_levels_not_numbers' : 'values_not_numbers', { detail: { column: X.name(all[i]), value: q.v[i] }, rows: [q.r] });
      if (recs.length < js.length + 2) return refuse('rpd_too_few_runs', { detail: { runs: recs.length, needed: js.length + 2 } });
      const factors = {}, coding = names.map((n, i) => { const v = recs.map(q => Number(q.v[i])); factors[String.fromCharCode(65 + i)] = v;
        return { name: n, letter: Object.keys(factors)[i], low: Math.min(...v), high: Math.max(...v), levels: new Set(v).size }; });
      const y = recs.map(q => q.v.slice(js.length).map(Number)), snr = ['larger', 'smaller', 'nominal'].includes(ch.designSnr) ? ch.designSnr : 'none';
      const unit = { level: 'one', column: null, n: recs.length, rows: recs.length, runs: true, design: { factors: names, coding, responses: resp, snr } };
      return done(X, X.run(id, { factors, y, names, responses: resp }, { snr }, unit, { group: -1, measure: -1, id: -1, unit: -1 }));
    }
    /* d_optimal_design */
    if (js.length < 1 || js.some(j => j < 0)) return refuse('opt_factors_missing');
    if (new Set(js).size !== js.length) return refuse('mix_columns_repeat');
    if (js.length > 20) return refuse('mix_too_many', { detail: { factors: js.length, most: 20 } });
    const rowsMode = ch.designCandidates === 'rows', { X, recs } = freeRows(cols, L, js, rowsMode), names = js.map(j => X.name(j));
    const model = OPT_MODELS.includes(ch.designModel) ? ch.designModel : 'quadratic', crit = ['A', 'I', 'G'].includes(ch.designCriterion) ? ch.designCriterion : 'D';
    const levels = [], coding = [];
    for (let i = 0; i < js.length; i++) {
      const vs = recs.map(q => q.v[i]).filter(t => t !== ''), bad = recs.find(q => q.v[i] !== '' && !NUMBER.test(q.v[i]));
      if (bad) return refuse('opt_levels_not_numbers', { detail: { column: names[i], value: bad.v[i] }, rows: [bad.r] });
      const lv = [...new Set(vs.map(Number))].sort((a, b) => a - b);
      if (lv.length < 2) return refuse('opt_one_level', { detail: { column: names[i] } });
      const mid = (lv[0] + lv[lv.length - 1]) / 2, half = (lv[lv.length - 1] - lv[0]) / 2;
      levels.push(lv); coding.push({ name: names[i], letter: String.fromCharCode(65 + i), low: lv[0], high: lv[lv.length - 1], mid, half, levels: lv.length, values: lv.length <= 100 ? lv : null });
    }
    const size = rowsMode ? recs.length : levels.reduce((a, l) => a * l.length, 1);
    if (size > 50000) return refuse('opt_too_many_candidates', { detail: { candidates: size } });
    const k = js.length, p = 1 + k + (model === 'linear' ? 0 : choose2(k)) + (model === 'quadratic' ? levels.filter(l => l.length >= 3).length : 0);
    const asked = ch.designRuns === undefined || ch.designRuns === null || ch.designRuns === '' ? null : Number(ch.designRuns);
    if (asked !== null && !(Number.isInteger(asked) && asked >= 1 && asked <= 500)) return refuse('opt_runs_bad');
    const runs = asked === null ? Math.min(500, p + 5) : asked;
    if (runs < p) return refuse('opt_too_few_runs', { detail: { runs, needed: p } });
    const code = (v, c) => (v - c.mid) / c.half, input = { model, runs, criterion: crit, names };
    if (rowsMode) { input.candidates = {}; coding.forEach((c, i) => { input.candidates[c.letter] = recs.map(q => code(Number(q.v[i]), c)); }); }
    else { input.factors = {}; coding.forEach((c, i) => { input.factors[c.letter] = levels[i].map(v => code(v, c)); }); }
    /* n counts the rows read (result.js checks them against the rows shown); the runs of the design are design.runs */
    const unit = { level: 'one', column: null, n: recs.length, rows: recs.length, runs: true, design: { factors: names, coding, candidates: rowsMode ? 'rows' : 'grid', candidateCount: size, model, criterion: crit, runs, terms: p } };
    return done(X, X.run(id, input, {}, unit, { group: -1, measure: -1, id: -1, unit: -1 }));
  }
  /* The rest of row 3.14 (job stats-g3-s4, 14 Dec 2026; families/mixture.js).
     mixture_design: typed on the "You chose" page, no column read: designQ components (2 to 12, typed: no default, so the list shows it as needing a number until it is typed), designType lattice (default) or centroid,
       designDegree (1 to 6, default 2; a lattice only), designCentroid yes (adds the overall centroid to a lattice). The components are named A, B, C, ...
     extreme_vertices_design: typed, no column read: designBounds, one line for each component: name, lowest proportion, highest proportion (2 to 12 lines);
       designFaces (0 to q - 2, default 0: the centroids of the faces up to that dimension); designCentroid no leaves out the overall centroid.
     mixture_process_design: the component columns (designFactors, each row one blend, as mixture_fit) and the process columns (designProcess): each
       process column lists its own settings, every distinct number once or more, in as many rows as it has; every blend is crossed with every combination.
     mixture_process_fit: as mixture_fit with process columns (designProcess, 1 to 6, numbers); designModel linear, quadratic (default) or special_cubic;
       designProcessModel main (default) or interaction.
     dynamic_taguchi: factors (designFactors; numbers or categories as typed) and the result columns of each run (designResponses, 2 or more), the signal
       level of each result column typed in designSignals (numbers, in the order of the result columns; left empty, the result columns' own names when
       they are numbers); designDynModel zero_point (default) or linear_equation. The run is the unit. */
  const MXD_NAMES = 'ABCDEFGHIJKL', binom = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
  const whole = (v, dflt) => { const t = v === undefined || v === null || v === '' ? String(dflt) : String(v).trim(); return /^\d+$/.test(t) ? Number(t) : NaN; };
  function typedMixDesign(ch) {
    const id = String(ch.id);
    if (id === 'mixture_design') {
      const q = whole(ch.designQ, ''), type = ch.designType === 'centroid' ? 'centroid' : 'lattice', m = whole(ch.designDegree, 2), centroid = type === 'lattice' && ch.designCentroid === 'yes';
      if (!(q >= 2 && q <= 12)) return refuse('mxd_components_bad');
      if (type === 'lattice' && !(m >= 1 && m <= 6)) return refuse('mxd_degree_bad');
      const count = type === 'lattice' ? binom(q + m - 1, m) : 2 ** q - 1;
      if (count > 5000) return refuse('mxd_too_many', { detail: { runs: count, most: 5000 } });
      const names = MXD_NAMES.slice(0, q).split('');
      const input = type === 'lattice' ? { q, design: 'lattice', degree: m, centroid, names } : { q, design: 'centroid', names };
      return g11Out(null, id, input, {}, { level: 'one', column: null, n: 0, rows: 0, runs: true, design: { factors: names, kind: type, degree: type === 'lattice' ? m : null, centroid } });
    }
    const lines = g11Text(ch.designBounds).split(/\r?\n/).map(t => t.trim()).filter(Boolean);
    if (!lines.length) return refuse('xv_bounds_missing');
    if (lines.length < 2 || lines.length > 12) return refuse('xv_components_bad', { detail: { lines: lines.length } });
    const names = [], lower = [], upper = [];
    for (let i = 0; i < lines.length; i++) {
      const parts = lines[i].split(/[\t;,]/).map(t => t.trim()), hi = parts[parts.length - 1], lo = parts[parts.length - 2], name = parts.slice(0, -2).join(', ').trim();
      if (parts.length < 3 || !name) return refuse('xv_line_bad', { detail: { line: i + 1 } });
      if (!NUMBER.test(lo) || !NUMBER.test(hi)) return refuse('xv_bounds_not_numbers', { detail: { line: i + 1 } });
      if (Number(lo) < 0 || Number(hi) > 1) return refuse('xv_bounds_not_proportions', { detail: { line: i + 1 } });
      names.push(name.slice(0, 100)); lower.push(Number(lo)); upper.push(Number(hi));
    }
    if (new Set(names).size !== names.length) return refuse('xv_names_repeat');
    const q = names.length, faces = whole(ch.designFaces, 0);
    if (!(faces >= 0 && faces <= q - 2)) return refuse('xv_faces_bad', { detail: { most: q - 2 } });
    const overall = ch.designCentroid !== 'no';
    return g11Out(null, id, { lower, upper, names, faceCentroids: faces, overallCentroid: overall }, {}, { level: 'one', column: null, n: 0, rows: 0, runs: true, design: { factors: names, lower, upper, faces, overall } });
  }
  /* the blends of the picked component columns (each row one blend, summing to 1 or 100) and the settings listed in each process column, crossed */
  function mixProcDesign(cols, L, ch, js) {
    const jz = pickedCols(cols, ch.designProcess);
    if (js.length < 2 || js.some(j => j < 0)) return refuse('mix_components_missing', { detail: { chosen: js.filter(j => j >= 0).length } });
    if (jz.length < 1 || jz.some(j => j < 0)) return refuse('mxp_process_missing');
    const all = js.concat(jz);
    if (new Set(all).size !== all.length) return refuse('mix_columns_repeat');
    if (js.length > 12) return refuse('mix_too_many', { detail: { factors: js.length, most: 12 } });
    if (jz.length > 6) return refuse('mix_too_many', { detail: { factors: jz.length, most: 6 } });
    const { X, recs } = freeRows(cols, L, js, true), names = js.map(j => X.name(j)), pnames = jz.map(j => X.name(j)), rows = [];
    for (const q of recs) {
      const bad = q.v.findIndex(t => !NUMBER.test(t));
      if (bad >= 0) return refuse('mix_not_numbers', { detail: { column: names[bad], value: q.v[bad] }, rows: [q.r] });
      const x = q.v.map(Number), neg = x.findIndex(t => t < 0);
      if (neg >= 0) return refuse('mix_negative', { detail: { column: names[neg], value: q.v[neg] }, rows: [q.r] });
      rows.push(x);
    }
    const sc = mixScale(rows.map(x => x.reduce((a, b) => a + b, 0)));
    if (sc.empty) return refuse('no_values');
    if (!sc.scale) return refuse('mix_not_proportions', { detail: { sum: String(Number(rows[sc.bad].reduce((a, b) => a + b, 0).toPrecision(6))), target: sc.target, mixed: sc.mixed }, rows: [recs[sc.bad].r] });
    const mixture = {}, process = {}, coding = [];
    names.forEach((n, i) => { mixture['x' + (i + 1)] = rows.map(r => r[i] / sc.scale); });
    for (let i = 0; i < jz.length; i++) {
      const lv = [];
      for (let r = 0; r < X.rows; r++) {
        const raw = cols[jz[i]].cells[r];
        if (blank(raw) || (typeof raw === 'string' && MISSING_TEXT.test(raw.trim())) || X.marked(r, jz[i])) continue;
        const t = norm(raw);
        if (!NUMBER.test(t)) return refuse('mxp_process_not_numbers', { detail: { column: pnames[i], value: t }, rows: [r] });
        if (!lv.includes(Number(t))) lv.push(Number(t));
      }
      lv.sort((a, b) => a - b);
      process['z' + (i + 1)] = lv; coding.push({ name: pnames[i], letter: 'z' + (i + 1), low: lv[0], high: lv[lv.length - 1], levels: lv.length });
    }
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const unit = { level: 'one', column: null, n: recs.length, rows: recs.length, runs: true, design: { factors: names, process: coding, percent: sc.scale === 100, blends: recs.length } };
    return done(X, X.run('mixture_process_design', { mixture, process, names }, {}, unit, { group: -1, measure: -1, id: -1, unit: -1 }));
  }
  /* a dynamic characteristic: the factors of each run and its results at the signal levels (Taguchi, Chowdhury and Wu 2005, ch. 5) */
  function dynamicRun(cols, L, ch, js) {
    const ks = pickedCols(cols, ch.designResponses);
    if (js.length < 1 || js.some(j => j < 0)) return refuse('rpd_factors_missing');
    if (ks.length < 2 || ks.some(j => j < 0)) return refuse('rpd_responses_missing', { detail: { chosen: ks.filter(j => j >= 0).length } });
    const all = js.concat(ks);
    if (new Set(all).size !== all.length) return refuse('mix_columns_repeat');
    if (js.length > 26) return refuse('mix_too_many', { detail: { factors: js.length, most: 26 } });
    const { X, recs } = freeRows(cols, L, all, true), names = js.map(j => X.name(j)), resp = ks.map(j => X.name(j));
    for (const q of recs) for (let i = js.length; i < all.length; i++) if (!NUMBER.test(q.v[i])) return refuse('values_not_numbers', { detail: { column: X.name(all[i]), value: q.v[i] }, rows: [q.r] });
    const typed = g11Text(ch.designSignals).split(/[\s,;]+/).filter(Boolean), src = typed.length ? typed : resp.map(n => String(n).replace(/\s*\([^)]*\)\s*$/, '').trim());
    if (!typed.length && !src.every(t => NUMBER.test(t))) return refuse('dyn_signals_missing');
    if (src.length !== ks.length) return refuse('dyn_signals_count', { detail: { given: src.length, needed: ks.length } });
    if (src.some(t => !NUMBER.test(t))) return refuse('dyn_signals_not_numbers');
    const signal = src.map(Number);
    if (recs.length < 2) return refuse('dyn_too_few_runs', { detail: { runs: recs.length } });
    const factors = {}, coding = names.map((n, i) => { const raw = recs.map(q => q.v[i]), nums = raw.every(t => NUMBER.test(t)); factors[String.fromCharCode(65 + i)] = nums ? raw.map(Number) : raw;
      const lv = [...new Set(nums ? raw.map(Number) : raw)]; return { name: n, letter: String.fromCharCode(65 + i), levels: lv.length, numeric: nums }; });
    const y = recs.map(q => q.v.slice(js.length).map(Number)), model = ch.designDynModel === 'linear_equation' ? 'linear_equation' : 'zero_point';
    const unit = { level: 'one', column: null, n: recs.length, rows: recs.length, runs: true, design: { factors: names, coding, responses: resp, signal, model } };
    return done(X, X.run('dynamic_taguchi', { factors, signal, y, names, responses: resp }, { model }, unit, { group: -1, measure: -1, id: -1, unit: -1 }));
  }
  /* ---- job stats-g3-s5, 10 Dec 2026 (families/groupmeans.js tukey_nonadditivity; families/pickedcols.js audps, dispersion_effects, conjoint) ----
     tukey_nonadditivity: the group column and a second factor picked on the "You chose" page (designFactor2), one value in each combination (a unit's
       rows averaged first, rule 3); the table goes to the engine with the second factor's levels as rows and the groups as columns. The cell is the unit.
     audps: the measurement read at the times of a picked column (designTime, numbers); each unit (the sheet's id or holder column; with none, the
       sheet is one unit) read at the same times, each once; designMax, the largest possible reading (100 for percent), for the relative areas.
     dispersion_effects: two-level factors picked (designFactors), coded -1 and +1 as the designed experiments are (twoLevels); rows with the same
       settings are repeats of one run: every run repeated gives ln s per run, no run repeated gives Box and Meyer's F* on the residuals of the
       main-effect model. The factors go to the engine as letters. The run is the unit.
     conjoint: the rating (the measurement) and the attribute columns picked (designFactors, 1 to 20); the sheet's id column, when there is one, is the
       respondent (each respondent's own part-worths and importances beside the pooled ones). One rating is one row. */
  const atCol = (cols, n) => { const t = typeof n === 'string' ? norm(n) : ''; return t ? cols.findIndex(c => norm(c.name === undefined || c.name === null ? '' : c.name) === t) : -1; };
  function tukeyFamily(cols, L, ch, o, where, eng) {
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    const j = atCol(cols, ch.designFactor2);
    if (j < 0) return refuse('design_roles_missing', { detail: { roles: ['designFactor2'] } });
    if (j === where.group || j === where.measure || (where.id >= 0 && j === where.id)) return refuse('design_roles_repeat');
    const R = readRows(cols, L, ch, where, { design: [{ key: 'trt', col: where.group }, { key: 'f2', col: j }], values: [{ key: 'y', col: where.measure, kind: 'number' }], given: 'trt' });
    if (R.ok === false) return R;
    const X = R.X, recs = meanRows(R, eng, ['trt', 'f2'], ['y']); if (recs.ok === false) return recs;
    const sides = plan(o, [...new Set(recs.map(q => q.d.trt))]); if (!sides) return refuse('order_not_the_groups');
    const rowsOf = [...new Set(recs.map(q => q.d.f2))], cell = new Map();
    for (const q of recs) { const k = q.d.f2 + '\u0001' + q.d.trt; if (cell.has(k)) return refuse('tukey_cell_repeats', { detail: { row: q.d.f2, group: q.d.trt } }); cell.set(k, q.v.y); }
    for (const r of rowsOf) for (const g of sides) if (!cell.has(r + '\u0001' + g)) return refuse('tukey_cell_missing', { detail: { row: r, group: g } });
    if (rowsOf.length < 2) return refuse('tukey_one_level', { detail: { column: X.name(j) } });
    const table = rowsOf.map(r => sides.map(g => cell.get(r + '\u0001' + g)));
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const unit = Object.assign(unitFact(R, where, R.recs.length, recs !== R.recs), { n: recs.length, cell: true, design: { trt: X.name(where.group), factor2: X.name(j), rows: rowsOf.length, cols: sides.length } });
    return done(X, X.run('tukey_nonadditivity', { groups: sides.slice(), rows: rowsOf, table }, {}, unit, { group: where.group, measure: where.measure, id: where.id, unit: R.U.ucol }));
  }
  function audpsFamily(cols, L, ch, o, where) {
    const j = atCol(cols, ch.designTime);
    if (j < 0) return refuse('audpc_time_missing');
    if (j === where.measure || (where.id >= 0 && j === where.id)) return refuse('design_roles_repeat');
    const max = typeof ch.designMax === 'number' && Number.isFinite(ch.designMax) && ch.designMax > 0 ? ch.designMax : null;
    const R = readRows(cols, L, ch, where, { design: [], values: [{ key: 't', col: j, kind: 'number' }, { key: 'y', col: where.measure, kind: 'number' }] });
    if (R.ok === false) return R;
    const X = R.X, byUnit = new Map(), one = X.name(where.measure);
    for (const q of R.recs) { const u = q.u === null ? one : q.u; if (!byUnit.has(u)) byUnit.set(u, new Map()); const m = byUnit.get(u);
      if (m.has(q.v.t)) return refuse('audpc_time_repeats', { detail: { unit: u, time: q.v.t }, rows: [q.r] }); m.set(q.v.t, q.v.y); }
    if (!byUnit.size) return refuse('audpc_time_missing');
    const units = [...byUnit.keys()], times = [...byUnit.get(units[0]).keys()].sort((a, b) => a - b);
    if (times.length < 2) return refuse('audpc_too_few_times');
    for (const u of units) { const m = byUnit.get(u); if (m.size !== times.length || times.some(t => !m.has(t))) return refuse('audpc_times_differ', { detail: { unit: u, first: units[0] } }); }
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const input = { times, units: units.map(u => ({ name: u, values: times.map(t => byUnit.get(u).get(t)) })) };
    const unit = { level: R.U.level, column: R.U.ucol >= 0 ? X.name(R.U.ucol) : null, n: units.length, rows: R.recs.length, design: { factors: [X.name(j)], time: X.name(j), max, readings: times.length, measure: X.name(where.measure) } };
    return done(X, X.run('audps', input, max ? { max } : {}, unit, { group: -1, measure: where.measure, id: where.id, unit: R.U.ucol }));
  }
  function dispersionFamily(cols, L, ch, o, where) {
    const js = (Array.isArray(ch.designFactors) ? ch.designFactors : []).map(n => atCol(cols, n));
    if (js.length < 2 || js.some(x => x < 0)) return refuse('doe_factors_missing', { detail: { chosen: js.filter(x => x >= 0).length } });
    if (new Set(js).size !== js.length || js.includes(where.measure) || (where.id >= 0 && js.includes(where.id))) return refuse('doe_factors_repeat');
    if (js.length > 20) return refuse('doe_too_many_factors', { detail: { factors: js.length, most: 20 } });
    const R = readRows(cols, L, ch, where, { design: js.map((x, i) => ({ key: 'f' + i, col: x })), values: [{ key: 'y', col: where.measure, kind: 'number' }] });
    if (R.ok === false) return R;
    const X = R.X, names = js.map(x => X.name(x)), coding = [];
    for (let i = 0; i < js.length; i++) {
      const c = twoLevels(R.recs.map(q => q.d['f' + i]));
      if (!c) return refuse('doe_not_two_levels', { detail: { column: names[i], levels: new Set(R.recs.map(q => q.d['f' + i])).size } });
      coding.push({ name: names[i], letter: String.fromCharCode(65 + i), low: c.low, high: c.high, by: c.by });
    }
    const code = q => js.map((x, i) => (q.d['f' + i] === coding[i].high ? 1 : -1)), runs = new Map();
    for (const q of R.recs) { const k = code(q).join(','); if (!runs.has(k)) runs.set(k, { s: code(q), y: [] }); runs.get(k).y.push(q.v.y); }
    const list = [...runs.values()], reps = list.filter(r => r.y.length > 1).length;
    if (reps && reps < list.length) return refuse('disp_some_repeated', { detail: { repeated: reps, runs: list.length } });
    if (!reps && list.length < js.length + 2) return refuse('disp_too_few_runs', { detail: { runs: list.length, needed: js.length + 2 } });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const replicated = reps > 0, letters = coding.map(c => c.letter);
    const input = { design: list.map(r => r.s), y: replicated ? list.map(r => r.y) : list.map(r => r.y[0]), names: letters };
    const unit = { level: 'one', column: null, n: list.length, rows: R.recs.length, runs: true, design: { factors: names, coding, measure: X.name(where.measure), replicated, points: input.design } };
    return done(X, X.run('dispersion_effects', input, {}, unit, { group: -1, measure: where.measure, id: where.id, unit: R.U.ucol }));
  }
  function conjointFamily(cols, L, ch, o, where) {
    const js = (Array.isArray(ch.designFactors) ? ch.designFactors : []).map(n => atCol(cols, n));
    if (!js.length || js.some(x => x < 0)) return refuse('cj_attributes_missing', { detail: { chosen: js.filter(x => x >= 0).length } });
    if (new Set(js).size !== js.length || js.includes(where.measure) || (where.id >= 0 && js.includes(where.id))) return refuse('doe_factors_repeat');
    if (js.length > 20) return refuse('cj_too_many', { detail: { factors: js.length, most: 20 } });
    const R = readRows(cols, L, ch, where, { design: js.map((x, i) => ({ key: 'a' + i, col: x })), values: [{ key: 'y', col: where.measure, kind: 'number' }] });
    if (R.ok === false) return R;
    const X = R.X, names = js.map(x => X.name(x)), attributes = Object.create(null);   // no prototype: a column headed __proto__ reaches the engine, which refuses it
    if (new Set(names).size !== names.length) return refuse('doe_factors_repeat');
    js.forEach((x, i) => { const v = R.recs.map(q => q.d['a' + i]); attributes[names[i]] = v.every(t => NUMBER.test(t)) ? v.map(Number) : v; });
    const input = { ratings: R.recs.map(q => q.v.y), attributes };
    if (R.U.ucol >= 0) input.respondent = R.recs.map(q => q.u);
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const unit = { level: R.U.level, column: R.U.ucol >= 0 ? X.name(R.U.ucol) : null, n: R.U.ucol >= 0 ? new Set(input.respondent).size : R.recs.length, rows: R.recs.length,
      design: { factors: names, respondents: R.U.ucol >= 0, ratings: R.recs.length, measure: X.name(where.measure) } };
    return done(X, X.run('conjoint', input, {}, unit, { group: -1, measure: where.measure, id: where.id, unit: R.U.ucol }));
  }
  /* ---- job stats-g7-s2, 10 Dec 2026: more mixed models (rows 7.7, 7.8, 7.13 and 7.18; families/mixedmore.js). One row per reading: the group
     column, the measurement, the columns labelled as covariates, and the unit's columns as the labels name them (rule 1). The unit follows the design:
       mixed-slopes-ladder, mmrm, logmmrm: the id names each subject; the subject is the unit, the random intercept of the ladder and the cluster of
         the MMRM's covariance. When the design makes a holder, or what stands above it, the unit, they refuse (g7s2_unit_is_holder): these models
         have no holder level, and the subjects of one holder are never taken as independent
       glmm: the random intercept is the unit of rule 1 (the holder, what stands above it, or the id with several rows); a holder's label is read
         within its group only where rule 1a says so
     Model choices come from the plan, never from the values: the visit column (designTime, else the column marked as the date) and the covariance
     pattern (designCovariance; unstructured unless another is chosen) of the MMRM; the distribution (designFamily; binomial when the measurement is
     labelled yes-or-no) and the trials column (designTrials) of the GLMM; the ladder's random slopes are every part of its fixed model that changes
     within a subject, read from the group and covariate columns only (Barr et al. 2013). The ladder and the GLMM take 2 groups: their group effect is
     then one coefficient, whose test is the joint test. Numbers go to the engine as they are; nothing is averaged here. */
  const G7S2 = ['mixed-slopes-ladder', 'mmrm', 'logmmrm', 'glmm'];
  const G7S2_PATTERNS = ['unstructured', 'toeplitz', 'toeplitz-heterogeneous', 'ar1', 'ar1-heterogeneous', 'compound-symmetry', 'compound-symmetry-heterogeneous', 'exponential', 'antedependence', 'antedependence-heterogeneous'];
  const G7S2_FAMILIES = ['poisson', 'negative_binomial', 'binomial'];
  /* does a column change within one subject? Numbers compared as numbers (1 and 1.0 are one value), labels as text: the same test as the
     "You chose" page (families/mixedmore.js withinSubject) */
  function g7s2Within(s, a) {
    const m = new Map();
    for (let i = 0; i < s.length; i++) { const v = typeof a[i] === 'number' ? a[i] : String(a[i]); if (!m.has(s[i])) m.set(s[i], v); else if (m.get(s[i]) !== v) return true; }
    return false;
  }
  function g7s2Run(cols, L, ch, o, where) {
    const id = String(ch.id), y = where.measure, binary = !!(L.cols[y] && L.cols[y].sort === 'yesno'), visits = id === 'mmrm' || id === 'logmmrm';
    if (where.group < 0 || where.wide) return refuse('label_missing', { detail: 'given' });
    const covs = where.at('covariate').filter(j => ![y, where.group, where.id, where.holder].includes(j));
    const subjectModel = id !== 'glmm';
    if (subjectModel && where.id < 0) return refuse('label_missing', { detail: 'id' });
    let jt = -1, jn = -1, fam = '';
    const structure = ch.designCovariance === undefined || ch.designCovariance === null ? 'unstructured' : ch.designCovariance;
    if (visits) {
      jt = atCol(cols, ch.designTime); if (jt < 0) jt = where.date;
      if (jt < 0) return refuse('g7s2_time_missing');
      if ([y, where.id, where.group, where.holder].includes(jt) || covs.includes(jt)) return refuse('design_roles_repeat');
      if (!G7S2_PATTERNS.includes(structure)) return refuse('g7s2_bad_pattern');
    }
    if (id === 'glmm') {
      fam = binary ? 'binomial' : G7S2_FAMILIES.includes(ch.designFamily) ? ch.designFamily : '';
      if (!fam) return refuse('g7s2_family_missing');
      if (fam === 'binomial' && !binary) {
        jn = atCol(cols, ch.designTrials);
        if (jn < 0) return refuse('g7s2_trials_missing');
        if ([y, where.id, where.group, where.holder].includes(jn) || covs.includes(jn)) return refuse('design_roles_repeat');
      }
    }
    const values = [{ key: 'y', col: y, kind: binary ? 'yn' : 'number' }].concat(jt >= 0 ? [{ key: 't', col: jt, kind: 'text' }] : [], jn >= 0 ? [{ key: 'n', col: jn, kind: 'number' }] : [],
      covs.map((j, k) => ({ key: 'c' + k, col: j, kind: 'number' })));
    /* the ladder takes no `given`: one subject may be read under both groups, and its label then stays one subject */
    const R = readRows(cols, L, ch, where, Object.assign({ design: [{ key: 'g', col: where.group }], values }, id === 'mixed-slopes-ladder' ? {} : { given: 'g' }));
    if (R.ok === false) return R;
    const X = R.X, U = R.U, recs = R.recs, cellOf = (j, q) => norm(X.cell(j, q.r));
    if (subjectModel && U.level !== 'one' && U.ucol >= 0 && U.ucol !== where.id) return refuse('g7s2_unit_is_holder', { detail: { column: X.name(U.ucol) } });
    if (!recs.length) return refuse('g7s2_no_values');
    const sides = plan(o, [...new Set(recs.map(q => q.d.g))]); if (!sides) return refuse('order_not_the_groups');
    if (sides.length < 2) return refuse('g7s2_one_group', { detail: { groups: sides.length } });
    if (!visits && sides.length !== 2) return refuse('g7s2_two_groups', { detail: { groups: sides.length } });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const covKeys = covs.map((_, k) => 'c' + k), covNames = covs.map(j => X.name(j));
    const design = { measure: X.name(y), group: X.name(where.group), groups: sides.slice(), covariates: covNames };
    const unitOut = (j, n, extra) => ({ level: U.level, column: j >= 0 ? X.name(j) : null, n, rows: recs.length, design: Object.assign(design, { unit: j >= 0 ? X.name(j) : null }, extra || {}) });
    const colsOf = j => ({ group: where.group, measure: y, id: where.id, unit: j });
    if (subjectModel) {
      const s = recs.map(q => cellOf(where.id, q)), subjects = new Set(s).size;
      if (subjects === recs.length) return refuse('g7s2_one_reading_each', { detail: { column: X.name(where.id) } });
      if (id === 'mixed-slopes-ladder') {
        const data = { y: recs.map(q => q.v.y), g: recs.map(q => (q.d.g === sides[1] ? 1 : 0)), s };
        covKeys.forEach(k => { data[k] = recs.map(q => q.v[k]); });
        /* a random slope for each part of the fixed model that changes within a subject (Barr et al. 2013), read from the design columns, never from y */
        const slopes = ['g'].concat(covKeys).filter(k => g7s2Within(s, data[k]));
        if (!slopes.length) return refuse('g7s2_no_slope', { detail: { column: X.name(where.id) } });
        const model = { response: 'y', terms: ['g'].concat(covKeys), random: [{ group: 's', slopes }] };
        const slopeNames = slopes.map(k => (k === 'g' ? X.name(where.group) : covNames[covKeys.indexOf(k)]));
        return done(X, X.run(id, { model, data, labels: recs.map(q => q.d.g), order: sides.slice(), units: subjects, rows: recs.length }, {},
          unitOut(where.id, subjects, { subject: X.name(where.id), slopes: slopeNames }), colsOf(where.id)));
      }
      if (id === 'logmmrm' && recs.some(q => !(q.v.y > 0))) return refuse('not_positive');
      /* an MMRM takes only baseline covariates, one value per subject (EMA/CHMP/295050/2013; ruling of 10 Dec 2026): a covariate that changes
         within a subject is refused and named. Compared as numbers, the same way as the ladder's slopes and the "You chose" page */
      const vary = covKeys.findIndex(k => g7s2Within(s, recs.map(q => q.v[k])));
      if (vary >= 0) return refuse('g7s2_covariate_varies', { detail: { column: covNames[vary], subject: X.name(where.id) } });
      const data = { y: recs.map(q => q.v.y), g: recs.map(q => q.d.g), t: recs.map(q => q.v.t), s };
      covKeys.forEach(k => { data[k] = recs.map(q => q.v[k]); });
      const options = { response: 'y', group: 'g', time: 't', subject: 's', covariates: covKeys, structure, order: sides.slice() };
      return done(X, X.run(id, { data, units: subjects, rows: recs.length }, options, unitOut(where.id, subjects, { subject: X.name(where.id), time: X.name(jt), pattern: structure }), colsOf(where.id)));
    }
    /* glmm: the unit of rule 1 is the random intercept */
    if (U.ucol < 0) return refuse('g7s2_no_clusters');
    const u = recs.map(q => q.u), units = new Set(u).size;
    if (units === recs.length) return refuse('g7s2_no_clusters', { detail: { column: X.name(U.ucol) } });
    /* the holder the unit and several rows of one subject: two levels (subjects within holders) that one random intercept cannot hold; refused
       until the three-level screen (row 7.15) exists (ruling of 10 Dec 2026) */
    if (U.ucol !== where.id && where.id >= 0) {
      const ids = recs.map(q => cellOf(where.id, q));
      if (new Set(ids).size < ids.length) return refuse('g7s2_rows_within_subject', { detail: { column: X.name(U.ucol), subject: X.name(where.id) } });
    }
    if (!binary && recs.some(q => !(Number.isInteger(q.v.y) && q.v.y >= 0))) return refuse(fam === 'binomial' ? 'g7s2_not_trials' : 'g7s2_not_counts');
    if (jn >= 0 && recs.some(q => !(Number.isInteger(q.v.n) && q.v.n >= 1 && q.v.y <= q.v.n))) return refuse('g7s2_not_trials');
    const x = { g: recs.map(q => (q.d.g === sides[1] ? 1 : 0)) };
    covKeys.forEach(k => { x[k] = recs.map(q => q.v[k]); });
    const data = Object.assign({ y: recs.map(q => q.v.y), x, groups: { u } }, jn >= 0 ? { trials: recs.map(q => q.v.n) } : {});
    /* 25 nodes of adaptive Gauss-Hermite for the one random intercept: the engine's setting checked against the exact marginal likelihood (refs-sb20.json) */
    return done(X, X.run(id, { data, labels: recs.map(q => q.d.g), order: sides.slice(), units, rows: recs.length }, { family: fam, nAGQ: 25, ddf: 'between-within' },
      unitOut(U.ucol, units, { family: fam, trials: jn >= 0 ? X.name(jn) : null }), colsOf(U.ucol)));
  }
  /* ---- end of job stats-g7-s2 ---- */
  /* ---- job stats-g5-s1 (10 Dec 2026): a family of P values (rows 5.1, 5.5 to 5.8; families/padjust.js) ----
     One row is one test of the family: its P value in the column marked as the measurement, its name in the id column (else "Row n"). The rows
     are read top to bottom, and that is the order of a fixed sequence (fixed_sequence; Maurer, Hothorn and Lehmacher 1995), which the
     authors state was fixed before the data were seen. A blank cell, or text that means missing (NA), is a row left out and counted; a
     marked row is left out. A fixed sequence stops at the first row left out (fix round 1): only the rows above it are tested, it is
     unit.family.gap, and the rows after it (unit.family.after) are not tested. A cell that is not a number, or a number outside 0 to 1, refuses and names its row. No group column: groups mean
     the sheet holds data, not P values. The false discovery rate methods run only when the sealed plan marked the family as screening
     (o.sealed and o.screening from families/padjust.js buildOptions, which checks the seal's fingerprint and refuses a plan sealed after the
     data, o.sealIssue; policy TA-G1-4, STATS-LIST 5.5); the engine refuses them without it too. The plan's
     alpha (o.alpha) is passed on, so each test is rejected or not at the plan's level. Engine input { p } only: the names stay here. */
  const PADJ = ['holm', 'bonferroni', 'sidak', 'hochberg', 'hommel', 'fixed_sequence', 'benjamini_hochberg', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q'];
  const PADJ_FDR = ['benjamini_hochberg', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q'];
  const PADJ_MOST = 100000, PADJ_HOMMEL_MOST = 10000;   /* Hommel's adjustment takes m squared steps */
  const PNUM = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  function padjRun(cols, L, ch, o, where) {
    const id = String(ch.id), X = sheetOf(cols, L, where), y = where.measure;
    if (where.group >= 0 || where.wide) return refuse('padj_group_column', { detail: { column: X.name(where.group >= 0 ? where.group : y) } });
    const recs = [], after = [], seq = id === 'fixed_sequence', nameAt = r => (where.id >= 0 && !blank(X.cell(where.id, r)) ? norm(X.cell(where.id, r)) : '');
    let gap = null;
    for (let r = 0; r < X.rows; r++) {
      const raw = X.cell(y, r), t = blank(raw) ? '' : norm(raw), name = nameAt(r);
      if (!t && !name) continue;
      const m = X.marked(r, y);
      if (m || !t || MISSING_PV.test(t)) {
        X.leave(m ? (m.why ? String(m.why) : 'left_out') : X.blankWhy(r, y), r);
        /* the fixed sequence cannot pass a hypothesis it cannot test: it stops here */
        if (seq && !gap) { if (!recs.length) return refuse('padj_sequence_no_start', { detail: { row: r, name }, rows: [r] }); gap = { row: r, name }; }
        continue;
      }
      if (typeof raw !== 'number' && !PNUM.test(t)) return refuse('padj_not_number', { detail: { value: t, name }, rows: [r] });
      const v = typeof raw === 'number' ? raw : Number(t);
      if (!Number.isFinite(v)) return refuse('padj_not_number', { detail: { value: t, name }, rows: [r] });
      if (v < 0 || v > 1) return refuse('padj_outside_0_1', { detail: { value: t, name }, rows: [r] });
      (gap ? after : recs).push({ r, name, p: v });
    }
    if (recs.length + after.length < 2) return refuse('padj_too_few', { detail: { tests: recs.length + after.length } });
    const most = id === 'hommel' ? PADJ_HOMMEL_MOST : PADJ_MOST;
    if (recs.length > most) return refuse('padj_too_many', { detail: { tests: recs.length, most } });
    /* not sealed: the page asks for the mark (padjust.js asks); sealed without it, sealed after the data, or not matching its fingerprint: no run */
    if (PADJ_FDR.includes(id) && !(o.sealed === true && o.screening === true)) {
      if (o.sealed !== true) return refuse('padj_not_screening');
      return refuse(o.sealIssue === 'fingerprint' ? 'padj_seal_mismatch' : o.sealIssue === 'after_data' ? 'padj_sealed_after_data' : o.sealIssue === 'unchecked' ? 'padj_seal_unchecked' : 'padj_sealed_not_screening');
    }
    const alpha = typeof o.alpha === 'number' && o.alpha > 0 && o.alpha < 1 ? o.alpha : 0.05;
    const options = PADJ_FDR.includes(id) ? { alpha, family: 'screening' } : { alpha };
    /* the names and sheet rows of the tests go with the unit, which the Result page and the Report keep (families/padjust.js read) */
    const unit = { level: 'one', column: null, n: recs.length, rows: recs.length, family: { names: recs.map(q => q.name || ''), rows: recs.map(q => q.r),
      ...(gap ? { gap, after: { names: after.map(q => q.name || ''), rows: after.map(q => q.r), p: after.map(q => q.p) } } : {}) } };
    return done(X, X.run(id, { p: recs.map(q => q.p), measure: X.name(y) }, options, unit,
      { group: -1, measure: y, id: where.id, unit: -1 }));
  }
  /* ---- end of job stats-g5-s1 ---- */
  /* ---- job stats-g13-s1, 10 Dec 2026 (families/countpicks.js; rows 13.5 and 13.16 of docs/STATS-PROGRESS.md) ----
     poissonrate: the count of events (the measurement, whole numbers of 0 or more) and the amount observed of each row (a column picked on the "You
       chose" page, designTime: time, area or volume, above 0; never assumed to be 1). The rows of one unit (the sheet's id or holder column) are added
       up first, its events and its amount, so each unit is one row of the input; the engine is given the total events over the total amount.
     reri: the outcome (the measurement, yes or no), the two exposures picked (designFactors, exactly 2, each yes or no) and up to 20 covariates picked
       (reriCovariates, numbers); each row one unit, so rows that share a unit (an id or holder used twice) are refused, never pooled: the engine's
       logistic model takes each row as independent. A row with any of these blank is left out and counted (complete cases). */
  const G13_COV_MOST = 20;
  function g13Rate(cols, L, ch, o, where) {
    const j = atCol(cols, ch.designTime);
    if (j < 0) return refuse('rate_amount_missing');
    if (j === where.measure || (where.id >= 0 && j === where.id)) return refuse('design_roles_repeat');
    const R = readRows(cols, L, ch, where, { design: [], values: [{ key: 'y', col: where.measure, kind: 'number' }, { key: 't', col: j, kind: 'number' }] });
    if (R.ok === false) return R;
    const X = R.X, by = new Map();
    for (const q of R.recs) {
      if (!(Number.isInteger(q.v.y) && q.v.y >= 0)) return X.bad('rate_count_not_whole', where.measure, q.r, X.cell(where.measure, q.r));
      if (!(Number.isFinite(q.v.t) && q.v.t > 0)) return X.bad('rate_amount_not_positive', j, q.r, X.cell(j, q.r));
      const u = q.u === null ? q.r : String(q.u);   /* a row with no unit keyed by its number, a unit by its name: a number never equals a string, so no unit named "r:3" or "3" can take a row's place */
      if (!by.has(u)) by.set(u, { name: q.u === null ? (where.id >= 0 ? norm(X.cell(where.id, q.r)) : String(q.r + 1)) : q.u, events: 0, time: 0, rows: 0 });
      const b = by.get(u); b.events += q.v.y; b.time += q.v.t; b.rows++;
    }
    if (!by.size) return refuse('rate_no_rows');
    const units = [...by.values()], events = units.reduce((s, u) => s + u.events, 0), time = units.reduce((s, u) => s + u.time, 0);
    /* the engine's exact interval is checked to a total of 1e8 events (basic.mjs POISSON_MAX): the words of rate_count_too_large say so */
    if (!(events <= 1e8)) return refuse('rate_count_too_large');
    if (!Number.isFinite(time)) return refuse('rate_amount_too_large');
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    if (units.length < R.recs.length) X.warnings.push('rate_rows_added_within_units');
    const unit = { level: R.U.level, column: R.U.ucol >= 0 ? X.name(R.U.ucol) : null, n: units.length, rows: R.recs.length,
      design: { factors: [X.name(j)], amount: X.name(j), measure: X.name(where.measure) } };
    return done(X, X.run('poissonrate', { events, time, units: units.map(u => ({ name: u.name, events: u.events, time: u.time })), rowsRead: R.recs.length }, {}, unit,
      { group: -1, measure: where.measure, id: where.id, unit: R.U.ucol }));
  }
  function g13Reri(cols, L, ch, o, where) {
    const js = (Array.isArray(ch.designFactors) ? ch.designFactors : []).map(n => atCol(cols, n));
    if (js.length !== 2 || js.some(x => x < 0)) return refuse('reri_two_exposures', { detail: { chosen: js.filter(x => x >= 0).length } });
    const cs = (Array.isArray(ch.reriCovariates) ? ch.reriCovariates : []).map(n => atCol(cols, n));
    if (cs.some(x => x < 0)) return refuse('reri_covariate_missing');
    if (cs.length > G13_COV_MOST) return refuse('reri_too_many_covariates', { detail: { most: G13_COV_MOST, chosen: cs.length } });
    const all = js.concat(cs);
    if (new Set(all).size !== all.length || all.includes(where.measure) || (where.id >= 0 && all.includes(where.id))) return refuse('design_roles_repeat');
    /* two columns with one heading are refused before any family (duplicate_column_names), so a covariate never overwrites another */
    const R = readRows(cols, L, ch, where, { design: [], values: [{ key: 'y', col: where.measure, kind: 'yn' }, { key: 'a', col: js[0], kind: 'yn' }, { key: 'b', col: js[1], kind: 'yn' }]
      .concat(cs.map((c, i) => ({ key: 'c' + i, col: c, kind: 'number' }))) });
    if (R.ok === false) return R;
    const X = R.X;
    if (severalRows(R)) return refuse('reri_rows_share_units', { detail: { column: X.name(R.U.ucol) } });
    if (!R.recs.length) return refuse('reri_no_rows');
    /* a covariate of 3 to 10 whole numbers (a score, a grade, a count of children) would be read as a straight line: refused, naming it (ruling of
       10 Dec 2026); 2 values are a yes or no, more than 10 a measurement */
    for (const [i, c] of cs.entries()) {
      const vs = R.recs.map(q => q.v['c' + i]), u = new Set(vs);
      /* one value in every row: nothing to adjust for (the engine would call it separation); refused, naming it (fix round 1) */
      if (u.size < 2) return refuse('reri_covariate_one_value', { detail: { column: X.name(c) } });
      if (vs.every(Number.isInteger) && u.size >= 3 && u.size <= 10) return refuse('reri_covariate_few_values', { detail: { column: X.name(c), distinct: u.size } });
    }
    const covariates = Object.create(null);   // no prototype: a column headed __proto__ is a plain key, which the engine reads as a list or refuses
    cs.forEach((c, i) => { covariates[X.name(c)] = R.recs.map(q => q.v['c' + i]); });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const unit = { level: R.U.level, column: R.U.ucol >= 0 ? X.name(R.U.ucol) : null, n: R.recs.length, rows: R.recs.length,
      design: { factors: all.map(x => X.name(x)), exposures: js.map(x => X.name(x)), covariates: cs.map(x => X.name(x)), measure: X.name(where.measure),
        /* n and the number with the outcome in each of the four exposure groups, for the page's table (counts only) */
        cells: [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => { const g = R.recs.filter(q => q.v.a === a && q.v.b === b); return { a, b, n: g.length, yes: g.filter(q => q.v.y === 1).length }; }) } };
    const input = { outcome: R.recs.map(q => q.v.y), a: R.recs.map(q => q.v.a), b: R.recs.map(q => q.v.b) };
    if (cs.length) input.covariates = covariates;
    return done(X, X.run('reri', input, {}, unit, { group: -1, measure: where.measure, id: where.id, unit: R.U.ucol }));
  }
  /* ---- end of job stats-g13-s1 ---- */
  /* ---- job stats-g13-s2, 11 Dec 2026 (families/diagnostic.js; rows 13.12, 13.14 and 13.15 of docs/STATS-PROGRESS.md) ----
     roc and auc_difference: the outcome (the measurement) has exactly two levels, written as typed; the level that is the condition (scorePositive) and
       which way a higher score points (scoreDirection, higher or lower) are the user's choice, never read from the data; the score column (roc) or the two
       score columns (auc_difference, scoreColumns), numbers. A row missing any of its values is left out and counted, so two scores are always on the same rows.
     decision_curve and prediction_performance: the outcome yes or no (1 = yes) and the risk column (riskColumn), a number the model gave each row.
     Each row is one unit: rows that share a unit (an id or holder used twice) are refused, never pooled or averaged, since repeated readings of one
     subject are not independent. With no id column each row is taken as a unit and the unit says so (assumed). Nothing is rescaled: a risk of 35 is not read as 0.35. */
  function g13Diag(cols, L, ch, o, where) {
    const id = String(ch.id), y = where.measure, two = id === 'auc_difference', scored = id === 'roc' || two;
    const names = scored ? (Array.isArray(ch.scoreColumns) ? ch.scoreColumns : []) : [ch.riskColumn], need = two ? 2 : 1;
    const js = names.map(n => atCol(cols, n)).filter(x => x >= 0);
    if (js.length !== need || (!scored && typeof ch.riskColumn !== 'string')) return refuse(scored ? 'dx_scores_missing' : 'dx_risk_missing', { detail: { need, chosen: js.length } });
    if (new Set(js).size !== js.length || js.includes(y) || (where.id >= 0 && js.includes(where.id))) return refuse('design_roles_repeat');
    if (scored) {
      if (ch.scoreDirection !== 'higher' && ch.scoreDirection !== 'lower') return refuse('dx_direction_missing');
      if (typeof ch.scorePositive !== 'string' || !norm(ch.scorePositive)) return refuse('dx_positive_missing');
    }
    const R = readRows(cols, L, ch, where, { design: [], values: [{ key: 'y', col: y, kind: scored ? 'text' : 'yn' }].concat(js.map((c, i) => ({ key: 's' + i, col: c, kind: 'number' }))) });
    if (R.ok === false) return R;
    const X = R.X;
    if (severalRows(R)) return refuse('dx_rows_share_units', { detail: { column: X.name(R.U.ucol) } });
    if (!R.recs.length) return refuse('dx_no_rows');
    const ys = R.recs.map(q => q.v.y), levels = [...new Set(ys)];
    if (scored) { const k = caseClash(ys); if (k) return refuse('names_differ_only_in_case', { detail: { what: X.name(y), names: k } }); }
    if (levels.length > 2) return refuse('dx_outcome_levels', { detail: { levels: levels.length } });
    if (levels.length < 2) return refuse('dx_one_class', { detail: { level: scored ? String(levels[0]) : levels[0] === 1 ? 'yes' : 'no' } });
    const pos = scored ? norm(ch.scorePositive) : 1, neg = scored ? levels.find(l => l !== pos) : 0;
    if (scored && !levels.includes(pos)) return refuse('dx_positive_not_present', { detail: { level: pos } });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const m = ys.filter(v => v === pos).length, counts = { positive: m, negative: ys.length - m };
    const unit = { level: R.U.level, column: R.U.ucol >= 0 ? X.name(R.U.ucol) : null, n: R.recs.length, rows: R.recs.length,
      design: { measure: X.name(y), scores: js.map(c => X.name(c)), positive: scored ? pos : 'yes', negative: scored ? neg : 'no', direction: scored ? ch.scoreDirection : 'higher', counts, assumed: R.U.ucol < 0 } };
    const at = { group: -1, measure: y, id: where.id, unit: R.U.ucol };
    const sc = i => R.recs.map(q => q.v['s' + i]);
    if (id === 'roc') return done(X, X.run(id, [{ name: X.name(js[0]), values: sc(0) }, { name: X.name(y), values: ys.slice() }], { positive: pos, direction: ch.scoreDirection }, unit, at));
    if (two) { const input = { score1: sc(0), score2: sc(1), outcome: ys.slice() };
      if (R.U.ucol >= 0) input.units = R.recs.map(q => q.u);
      return done(X, X.run(id, input, { positive: pos, direction: ch.scoreDirection }, unit, at)); }
    return done(X, X.run(id, { outcome: ys.slice(), risk: sc(0) }, id === 'prediction_performance' ? { level: 0.95 } : {}, unit, at));
  }
  /* ---- end of job stats-g13-s2 ---- */
  /* ---- job stats-g12-s1, 11 Dec 2026 (families/survivaltests.js; rows 12.6 to 12.9 of docs/STATS-PROGRESS.md) ----
     logrank-trend and weighted-logrank read a group column, a time and an event answer like the Kaplan-Meier test; life_table and parametric-survival read one
     sample (a marked group column refuses: the groups would be pooled without being asked). The event is answered yes or no (1 or 0), never guessed from the
     values; a blank event leaves the row out, a blank time refuses; a negative time refuses (zero too for the parametric model). One row is one unit: rows that share a unit (an id used twice)
     are refused, never reduced to a first event here. Picks, never defaults: logrank-trend the order of the groups (trendOrder, every group once, lowest first),
     weighted-logrank the weighting (survWeight), life_table the width of an interval (lifeWidth, in the unit of the time column), parametric-survival the
     distribution (survFamily) and the share whose time is asked for (survShare). Nothing is allowed for (a start or source column refuses). */
  const G12 = ['logrank-trend', 'weighted-logrank', 'life_table', 'parametric-survival'], G12_WEIGHTS = ['gehan-breslow', 'tarone-ware', 'peto-prentice'];
  const G12_FAMILIES = ['weibull', 'exponential', 'lognormal', 'loglogistic'], G12_SHARES = ['0.01', '0.05', '0.1', '0.25', '0.5'], G12_MOST_GROUPS = 30, G12_MOST_BREAKS = 100;
  function g12Surv(cols, L, ch, o, where) {
    const id = String(ch.id), grouped = id === 'logrank-trend' || id === 'weighted-logrank', t = timeCol(L, where);
    if (where.event < 0) return refuse('label_missing', { detail: 'event' });
    if (t < 0) return refuse('label_missing', { detail: 'time' });
    if (grouped && where.group < 0) return refuse('label_missing', { detail: 'given' });
    if (!grouped && where.group >= 0) return refuse('sv_groups_marked');
    if (blockCols(L, where).length) return refuse('design_not_mapped', { detail: { what: 'allowing_for_something_with_this_test', id } });
    const R = readRows(cols, L, ch, where, { design: grouped ? [{ key: 'factor', col: where.group }] : [], values: [{ key: 'e', col: where.event, kind: 'yn' }, { key: 't', col: t, kind: 'time' }], given: grouped ? 'factor' : undefined });
    if (R.ok === false) return R;
    const X = R.X, recs = R.recs;
    if (severalRows(R)) return refuse('sv_rows_share_units', { detail: { column: X.name(R.U.ucol) } });
    if (!recs.length) return refuse('sv_no_rows');
    /* a time of zero is allowed where the engine door accepts it (the trend, the weighted test and the life table, checked on 11 Dec 2026); the parametric model works on the log of the time */
    const log = id === 'parametric-survival', bad = recs.find(q => (log ? !(q.v.t > 0) : !(q.v.t >= 0)));
    if (bad) return refuse(log ? 'sv_time_not_positive' : 'sv_time_negative', { detail: { value: bad.v.t }, rows: [bad.r] });
    if (!recs.some(q => q.v.e === 1)) return refuse('sv_no_events');
    const time = recs.map(q => q.v.t), event = recs.map(q => q.v.e), maxTime = time.reduce((m, v) => (v > m ? v : m), 0), minTime = time.reduce((m, v) => (v < m ? v : m), Infinity), design = { measure: X.name(t), eventCol: X.name(where.event), events: event.filter(e => e === 1).length, maxTime, minTime, assumed: R.U.ucol < 0 };
    let input, options = {};
    if (grouped) {
      const groups = [...new Set(recs.map(q => q.d.factor))];
      if (groups.length < 2) return refuse('sv_one_group');
      if (groups.length > G12_MOST_GROUPS) return refuse('sv_too_many_groups', { detail: { groups: groups.length, most: G12_MOST_GROUPS } });
      let order;
      if (id === 'logrank-trend') {
        order = Array.isArray(ch.trendOrder) ? ch.trendOrder.map(v => norm(v)) : [];
        if (!order.length || order.some(v => !v)) return refuse('sv_order_missing');
        if (order.length !== groups.length || new Set(order).size !== order.length || !order.every(g => groups.includes(g))) return refuse('sv_order_not_the_groups');
        options = { order, weights: 'logrank' };
      } else {
        if (!G12_WEIGHTS.includes(ch.survWeight)) return refuse('sv_weight_missing');
        order = plan(o, groups); if (!order) return refuse('order_not_the_groups');
        options = { order, weights: ch.survWeight }; design.weight = ch.survWeight;
      }
      input = { time, event, group: recs.map(q => q.d.factor) };
      Object.assign(design, { order, groupCol: X.name(where.group), counts: order.map(g => ({ group: g, n: recs.filter(q => q.d.factor === g).length, events: recs.filter(q => q.d.factor === g && q.v.e === 1).length })) });
    } else if (id === 'life_table') {
      const w = ch.lifeWidth;
      if (typeof w !== 'number' || !Number.isFinite(w) || !(w > 0)) return refuse('sv_width_missing');
      const k = Math.floor(maxTime / w) + 1;
      if (k < 2) return refuse('sv_width_too_wide', { detail: { width: w, longest: maxTime } });
      if (k > G12_MOST_BREAKS) return refuse('sv_too_many_intervals', { detail: { intervals: k, most: G12_MOST_BREAKS } });
      const breaks = Array.from({ length: k }, (_, i) => Number((i * w).toPrecision(12)));
      input = { time, event, breaks }; design.width = w;
    } else {
      if (!G12_FAMILIES.includes(ch.survFamily)) return refuse('sv_family_missing');
      if (!G12_SHARES.includes(ch.survShare)) return refuse('sv_share_missing');
      input = { time, event };
      options = { time: 'time', event: 'event', terms: [], family: ch.survFamily, share: ch.survShare };
      Object.assign(design, { family: ch.survFamily, share: Number(ch.survShare) });
    }
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run(id, input, options, Object.assign(unitFact(R, where, recs.length), { design }), { group: grouped ? where.group : -1, measure: t, id: where.id, unit: R.U.ucol }));
  }
  /* ---- end of job stats-g12-s1 ---- */
  /* ---- job stats-g12-s2, 11 Dec 2026 (families/survivalrisks.js; rows 12.12 and 12.13 of docs/STATS-PROGRESS.md) ----
     competing: one status column holds several values (the event of interest, other events that stop it, and censored); the user names the event of interest
     and the censored value on the "You chose" page, never guessed from the values (the engine's default censored value 0 is not assumed). Status is read as
     text, so numbers and words both work; two values that look like one (Dead and dead, 1 and 1.0) refuse. One row is one unit: rows that share an id refuse,
     and units that share a holder refuse (the Fine-Gray engine and Gray's test have no cluster allowance). Things allowed for become strata of Gray's test.
     A blank status leaves the row out, counted. A group with no event of interest refuses; the horizon is blank (the shortest follow-up of a group) or a time
     not beyond it.
     dailychecks: two time columns, labelled as the day last seen alive and the day found dead; the user says whether they are the days of the checks or the
     ends of an interval (left, right]. A blank right end counts as right-censored only with the reason "Still alive at the end" or "Lost" (as icluster), else
     refuses; dates are not read; the two columns must carry the same unit; left after right refuses; with checks the found-dead time must be later; as an
     interval a zero width is an exact time, counted and said. */
  const G12R = ['competing', 'dailychecks'], CR_MOST_STATUS = 20, CR_NONE = '~no-censoring';
  const crKey = v => { const t = norm(v); return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t) ? 'n' + Number(t) : 't' + t.toLowerCase(); };
  const unitInName = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s)); return m ? m[1].trim() : ''; };
  const noMore = (R, X) => (!severalRows(R) ? null : R.U.level !== 'one' ? refuse('cr_clusters') : refuse('sv_rows_share_units', { detail: { column: X.name(R.U.ucol) } }));
  function g12Risk(cols, L, ch, o, where) { return ch.id === 'competing' ? g12Comp(cols, L, ch, o, where) : g12Interval(cols, L, ch, o, where); }
  function g12Comp(cols, L, ch, o, where) {
    const t = timeCol(L, where);
    if (where.event < 0) return refuse('label_missing', { detail: 'event' });
    if (t < 0) return refuse('label_missing', { detail: 'time' });
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    const blocks = blockCols(L, where), bkeys = blocks.map((j, i) => 'block' + (i + 1));
    const R = readRows(cols, L, ch, where, { design: [{ key: 'factor', col: where.group }].concat(blocks.map((j, i) => ({ key: bkeys[i], col: j }))), values: [{ key: 's', col: where.event, kind: 'text' }, { key: 't', col: t, kind: 'time' }], given: 'factor' });
    if (R.ok === false) return R;
    const X = R.X, recs = R.recs, shared = noMore(R, X);
    if (shared) return shared;
    if (!recs.length) return refuse('sv_no_rows');
    const neg = recs.find(q => !(q.v.t >= 0));
    if (neg) return refuse('sv_time_negative', { detail: { value: neg.v.t }, rows: [neg.r] });
    const statuses = [...new Set(recs.map(q => q.v.s))];
    if (statuses.length > CR_MOST_STATUS) return refuse('cr_too_many_statuses', { detail: { count: statuses.length } });
    const seen = new Map();
    for (const s of statuses) { const k = crKey(s); if (seen.has(k)) return refuse('cr_status_look_alike', { detail: { a: seen.get(k), b: s } }); seen.set(k, s); }
    if (statuses.includes(CR_NONE)) return refuse('cr_status_is_sentinel');
    const cause = typeof ch.crCause === 'string' ? norm(ch.crCause) : '', cens = typeof ch.crCensored === 'string' ? norm(ch.crCensored) : '', none = cens === CR_NONE;
    if (!cause) return refuse('cr_cause_missing');
    if (!cens) return refuse('cr_censored_missing');
    if (!statuses.includes(cause)) return refuse('cr_cause_not_present', { detail: { value: cause } });
    if (!none && !statuses.includes(cens)) return refuse('cr_censored_not_present', { detail: { value: cens } });
    if (cause === cens) return refuse('cr_cause_is_censoring');
    const groups = [...new Set(recs.map(q => q.d.factor))];
    if (groups.length < 2) return refuse('sv_one_group');
    if (groups.length > G12_MOST_GROUPS) return refuse('sv_too_many_groups', { detail: { groups: groups.length, most: G12_MOST_GROUPS } });
    const order = plan(o, groups); if (!order) return refuse('order_not_the_groups');
    const top = rs => rs.reduce((m, q) => (q.v.t > m ? q.v.t : m), 0);
    const counts = order.map(g => { const rs = recs.filter(q => q.d.factor === g); return { group: g, n: rs.length, events: rs.filter(q => q.v.s === cause).length, competing: rs.filter(q => q.v.s !== cause && q.v.s !== cens).length, censored: rs.filter(q => q.v.s === cens).length, last: top(rs), by: statuses.map(s => [s, rs.filter(q => q.v.s === s).length]) }; });
    if (counts.every(c => c.events === 0)) return refuse('cr_no_events_of_cause', { detail: { value: cause } });
    const last = Math.min(...counts.map(c => c.last)), h = typeof ch.crHorizon === 'number' ? ch.crHorizon : null;
    if (h !== null && !(Number.isFinite(h) && h > 0)) return refuse('cr_horizon_not_positive');
    if (h !== null && h > last) return refuse('cr_horizon_beyond', { detail: { horizon: h, last } });
    const strata = bkeys.length ? recs.map(q => bkeys.map(k => q.d[k]).join(' | ')) : null;
    const input = { time: recs.map(q => q.v.t), status: recs.map(q => q.v.s), group: recs.map(q => q.d.factor) }, options = { cause, censored: cens, order };
    if (strata) input.strata = strata;
    if (h !== null) options.horizon = h;
    if (o.sesoi !== undefined && o.sesoi !== null) options.sesoi = o.sesoi;
    const design = { measure: X.name(t), unit: unitInName(X.name(t)), eventCol: X.name(where.event), groupCol: X.name(where.group), cause, censored: none ? '' : cens, noCensoring: none, competing: statuses.filter(s => s !== cause && s !== cens),
      order, counts, lastFollowUp: last, horizon: h === null ? last : h, horizonFrom: h === null ? 'shortest_follow_up' : 'chosen', assumed: R.U.ucol < 0,
      strata: strata ? [...new Set(strata)].map(s => ({ stratum: s, n: strata.filter(v => v === s).length, events: recs.filter((q, i) => strata[i] === s && q.v.s === cause).length })) : null, strataCols: blocks.map(j => X.name(j)) };
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run('competing', input, options, Object.assign(unitFact(R, where, recs.length), { design }), { group: where.group, measure: t, id: where.id, unit: R.U.ucol }));
  }
  function g12Interval(cols, L, ch, o, where) {
    const sa = where.seenAlive, fd = where.foundDead;
    if (sa < 0) return refuse('label_missing', { detail: 'last_seen_alive' });
    if (fd < 0) return refuse('label_missing', { detail: 'found_dead' });
    if (where.group < 0) return refuse('label_missing', { detail: 'given' });
    if (blockCols(L, where).length) return refuse('design_not_mapped', { detail: { what: 'allowing_for_something_with_this_test', id: 'dailychecks' } });
    const layout = ch.ivLayout;
    if (layout !== 'checks' && layout !== 'intervals') return refuse('iv_layout_missing');
    const X = sheetOf(cols, L, where), U = unitOf(L, where, ch, X.notes, X.warnings); if (U.ok === false) return U;
    const ua = unitInName(X.name(sa)), ub = unitInName(X.name(fd));
    if (ua !== ub) return refuse('iv_units_differ', { detail: { a: ua, b: ub } });
    const recs = [];
    for (let r = 0; r < X.rows; r++) {
      const cells = [where.group, sa, fd].map(j => X.cell(j, r));
      if (cells.every(blank) && (where.id < 0 || blank(X.cell(where.id, r)))) continue;
      const m = [sa, fd].map(j => X.marked(r, j)).find(Boolean);
      if (m) { X.leave(m.why ? String(m.why) : 'left_out', r); continue; }
      if (blank(cells[0])) { X.leave('no_group', r); continue; }
      if (where.id >= 0 && blank(X.cell(where.id, r))) { X.leave('no_id', r); continue; }
      if (U.ucol >= 0 && blank(X.cell(U.ucol, r))) { X.leave('no_holder', r); continue; }
      if (blank(cells[1])) return refuse('iv_left_blank', { rows: [r] });
      const a = num(cells[1]); if (Number.isNaN(a) || a < 0) return X.bad('values_not_numbers', sa, r, cells[1]);
      let f = null;
      if (blank(cells[2])) {
        const why = X.blankWhy(r, fd);
        if (why === 'blank') return refuse('iv_right_blank', { rows: [r] });
        if (!CENSORED.includes(why)) { X.leave(why, r); continue; }
      } else {
        f = num(cells[2]); if (Number.isNaN(f)) return X.bad('values_not_numbers', fd, r, cells[2]);
        if (layout === 'checks' ? !(f > a) : f < a) return refuse(layout === 'checks' ? 'iv_not_after' : 'iv_right_before_left', { detail: { left: a, right: f }, rows: [r] });
      }
      recs.push({ r, u: U.ucol >= 0 ? norm(X.cell(U.ucol, r)) : null, g: norm(cells[0]), a, f });
    }
    const clash = caseClash(recs.map(q => q.g)); if (clash) return refuse('names_differ_only_in_case', { detail: { what: X.name(where.group), names: clash } });
    if (U.ucol >= 0) {
      const ids = recs.map(q => q.u), k = caseClash(ids); if (k) return refuse('names_differ_only_in_case', { detail: { what: U.ucol === where.id ? 'id' : 'holder', names: k } });
      if (new Set(ids).size < ids.length) return U.level !== 'one' ? refuse('cr_clusters') : refuse('sv_rows_share_units', { detail: { column: X.name(U.ucol) } });
    }
    if (!recs.length) return refuse('sv_no_rows');
    if (!recs.some(q => q.f !== null)) return refuse('iv_no_events');
    const groups = [...new Set(recs.map(q => q.g))];
    if (groups.length < 2) return refuse('sv_one_group');
    if (groups.length > G12_MOST_GROUPS) return refuse('sv_too_many_groups', { detail: { groups: groups.length, most: G12_MOST_GROUPS } });
    const order = plan(o, groups); if (!order) return refuse('order_not_the_groups');
    const counts = order.map(g => { const rs = recs.filter(q => q.g === g); return { group: g, n: rs.length, events: rs.filter(q => q.f !== null).length, censored: rs.filter(q => q.f === null).length, exact: rs.filter(q => q.f !== null && q.f === q.a).length }; });
    const at = typeof ch.ivAt === 'number' && Number.isFinite(ch.ivAt) && ch.ivAt >= 0 ? ch.ivAt : null;
    const input = layout === 'checks' ? { lastAlive: recs.map(q => q.a), foundDead: recs.map(q => q.f), group: recs.map(q => q.g) } : { left: recs.map(q => q.a), right: recs.map(q => q.f), group: recs.map(q => q.g) };
    const options = { order }; if (at !== null) options.at = at;
    if (o.sesoi !== undefined && o.sesoi !== null) options.sesoi = o.sesoi;
    const design = { measure: X.name(sa), leftCol: X.name(sa), rightCol: X.name(fd), unit: ua, layout, groupCol: X.name(where.group), order, counts, exact: counts.reduce((s, c) => s + c.exact, 0), at, assumed: U.ucol < 0 };
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run('dailychecks', input, options, Object.assign({ level: U.level, column: U.ucol >= 0 ? X.name(U.ucol) : null, n: recs.length, rows: recs.length, design }), { group: where.group, measure: sa, id: where.id, unit: U.ucol }));
  }
  /* ---- end of job stats-g12-s2 ---- */
  /* ---- job stats-g9-s1 (11 Dec 2026): rows 9.2, 9.7, 9.12 and 9.18 of docs/STATS-PROGRESS.md (families/causalmodels.js; decisions: docs/jobs/g9-s1/DECISIONS.md) ----
     Every column and number is the user's, chosen or typed on the "You chose" page, never read from the data:
       hausman             pnOutcome, pnUnit (the unit followed over time), pnRegressors, pnTime (optional). Rows repeat per unit on purpose; a row with a unit or a time
                           missing, or a value missing in the outcome or a regressor, is left out and counted; two rows of one unit at one time refuse; no unit with more
                           than one row refuses (engine door hausman, engine/mixed/hausman.mjs)
       iv_2sls             tslsOutcome, tslsEndogenous, tslsInstruments, tslsControls: one row per unit (rows that share an id or holder refuse), fewer instruments than
                           endogenous columns refuse; the interval level is 1 - the plan's alpha (engine door iv_2sls, engine/results/causal.mjs)
       propensity_scores   psTreatment (two values after rows left out), psTreated (which value is the treated), psCovariates (numbers), psEstimand (ATE or ATT): one row per
                           unit; no outcome is read, no trimming and no matching (engine door propensity_scores, engine/did/propensity.mjs)
       e_value             typed numbers only (evMeasure, evEstimate, evLower, evUpper, evSe, evRare), no column read (engine door e_value, engine/results/evalue.mjs) */
  const G9 = ['hausman', 'iv_2sls', 'propensity_scores'], G9_MOST = 20, G9_MEASURES = ['rr', 'or', 'hr', 'smd'];
  const g9Fin = v => typeof v === 'number' && Number.isFinite(v);
  const g9Pick = (cols, v) => (Array.isArray(v) ? v : []).map(n => atCol(cols, n));
  /* text that means missing (NA, -, .) in a column read as numbers is a blank; a unit, a time or a treatment is never changed */
  const g9Clean = (cols, numeric) => cols.map((c, j) => (!numeric.has(j) ? c : Object.assign({}, c, { cells: c.cells.map(v => (typeof v === 'string' && MISSING_TEXT.test(v.trim()) ? '' : v)) })));
  /* a name stored on the plan that no column has now (renamed or deleted): said, never skipped */
  const g9Gone = (cols, names, js) => { for (let i = 0; i < names.length; i++) if (js[i] < 0) return refuse('g9_column_gone', { detail: { column: String(names[i]).slice(0, 40) } }); return null; };
  function g9Family(cols, L, ch, o, where) { return ch.id === 'hausman' ? g9Panel(cols, L, ch, o, where) : ch.id === 'iv_2sls' ? g9Iv(cols, L, ch, o, where) : g9Propensity(cols, L, ch, o, where); }
  function g9Panel(cols, L, ch, o, where) {
    const given = v => typeof v === 'string' && v.trim() !== '', at = v => (given(v) ? atCol(cols, v) : -1);
    if (!given(ch.pnOutcome)) return refuse('pan_outcome_missing');
    if (!given(ch.pnUnit)) return refuse('pan_unit_missing');
    const xs = g9Pick(cols, ch.pnRegressors), y = at(ch.pnOutcome), u = at(ch.pnUnit), t = at(ch.pnTime);
    if (!xs.length) return refuse('pan_regressors_missing');
    const gone = g9Gone(cols, [ch.pnOutcome, ch.pnUnit].concat(given(ch.pnTime) ? [ch.pnTime] : [], ch.pnRegressors), [y, u].concat(given(ch.pnTime) ? [t] : [], xs)); if (gone) return gone;
    const all = [y, u].concat(t >= 0 ? [t] : [], xs);
    if (new Set(all).size !== all.length) return refuse('g9_roles_repeat');
    if (xs.length > G9_MOST) return refuse('g9_too_many', { detail: { chosen: xs.length, most: G9_MOST } });
    const X = sheetOf(g9Clean(cols, new Set([y].concat(xs))), L, where), vals = [y].concat(xs), recs = [];
    for (let r = 0; r < X.rows; r++) {
      if (all.every(j => blank(X.cell(j, r)))) continue;
      const mk = all.map(j => X.marked(r, j)).find(Boolean);
      if (mk) { X.leave(mk.why ? String(mk.why) : 'left_out', r); continue; }
      if (blank(X.cell(u, r)) || (t >= 0 && blank(X.cell(t, r)))) { X.leave('incomplete', r); continue; }
      const bj = vals.find(j => blank(X.cell(j, r))); if (bj !== undefined) { X.leave(X.blankWhy(r, bj), r); continue; }
      const v = vals.map(j => scoreNum(L.cols[j], X.cell(j, r))), bad = v.findIndex(q => Number.isNaN(q));
      if (bad >= 0) return X.bad('values_not_numbers', vals[bad], r, X.cell(vals[bad], r));
      recs.push({ r, u: norm(X.cell(u, r)), t: t >= 0 ? norm(X.cell(t, r)) : null, y: v[0], x: v.slice(1) });
    }
    if (!recs.length) return refuse('g9_no_rows');
    const clash = caseClash(recs.map(q => q.u)); if (clash) return refuse('names_differ_only_in_case', { detail: { what: X.name(u), names: clash } });
    if (t >= 0) { const seen = new Map(); for (const q of recs) { const k = q.u + '\u0001' + q.t; if (seen.has(k)) return refuse('pan_duplicate_unit_time', { detail: { unit: q.u, time: q.t }, rows: [q.r] }); seen.set(k, q.r); } }
    const per = new Map(); for (const q of recs) per.set(q.u, (per.get(q.u) || 0) + 1);
    const most = Math.max(...per.values()), least = Math.min(...per.values());
    if (most < 2) return refuse('pan_units_do_not_repeat', { detail: { column: X.name(u) } });
    if (per.size < 2) return refuse('pan_one_unit', { detail: { column: X.name(u) } });
    const data = { u: recs.map(q => q.u), y: recs.map(q => q.y) }; xs.forEach((_, i) => { data['x' + (i + 1)] = recs.map(q => q.x[i]); }); if (t >= 0) data.t = recs.map(q => q.t);
    const input = { data, unit: 'u', response: 'y', regressors: xs.map((_, i) => 'x' + (i + 1)) }; if (t >= 0) input.time = 't';
    const design = { outcome: X.name(y), unitCol: X.name(u), timeCol: t >= 0 ? X.name(t) : '', regressors: xs.map(j => X.name(j)), rowsPerUnit: { min: least, max: most }, balanced: least === most, singletons: [...per.values()].filter(k => k === 1).length };
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run('hausman', input, {}, { level: 'one', column: X.name(u), n: per.size, rows: recs.length, design }, { group: -1, measure: y, id: where.id, unit: u }));
  }
  function g9Iv(cols, L, ch, o, where) {
    const given = v => typeof v === 'string' && v.trim() !== '';
    if (!given(ch.tslsOutcome)) return refuse('tsls_outcome_missing');
    const en = g9Pick(cols, ch.tslsEndogenous), zs = g9Pick(cols, ch.tslsInstruments), cs = g9Pick(cols, ch.tslsControls), y = atCol(cols, ch.tslsOutcome);
    if (!en.length) return refuse('tsls_endogenous_missing');
    if (!zs.length) return refuse('tsls_instruments_missing');
    const names = [ch.tslsOutcome].concat(ch.tslsEndogenous, ch.tslsInstruments, Array.isArray(ch.tslsControls) ? ch.tslsControls : []), gone = g9Gone(cols, names, [y].concat(en, zs, cs)); if (gone) return gone;
    const all = [y].concat(en, zs, cs);
    if (new Set(all).size !== all.length || (where.id >= 0 && all.includes(where.id)) || (where.holder >= 0 && all.includes(where.holder))) return refuse('g9_roles_repeat');
    if (all.length > G9_MOST) return refuse('g9_too_many', { detail: { chosen: all.length, most: G9_MOST } });
    if (zs.length < en.length) return refuse('tsls_under_identified', { detail: { endogenous: en.length, instruments: zs.length } });
    const values = [{ key: 'y', col: y, kind: 'number' }].concat(en.map((j, i) => ({ key: 'e' + i, col: j, kind: 'number' })), zs.map((j, i) => ({ key: 'z' + i, col: j, kind: 'number' })), cs.map((j, i) => ({ key: 'c' + i, col: j, kind: 'number' })));
    const R = readRows(g9Clean(cols, new Set(all)), L, ch, where, { design: [], values }); if (R.ok === false) return R;
    const X = R.X, recs = R.recs;
    if (severalRows(R)) return refuse('g9_rows_share_unit', { detail: { column: X.name(R.U.ucol) } });
    if (!recs.length) return refuse('g9_no_rows');
    const col = (p, k) => Object.fromEntries(Array.from({ length: k }, (_, i) => [p + (i + 1), recs.map(q => q.v[p + i])]));
    const input = { y: recs.map(q => q.v.y), endogenous: col('e', en.length), instruments: col('z', zs.length) }; if (cs.length) input.exogenous = col('c', cs.length);
    const level = 1 - (typeof o.alpha === 'number' && o.alpha > 0 && o.alpha < 0.5 ? o.alpha : 0.05);
    const unit = Object.assign(unitFact(R, where, recs.length), { design: { outcome: X.name(y), endogenous: en.map(j => X.name(j)), instruments: zs.map(j => X.name(j)), controls: cs.map(j => X.name(j)), excess: zs.length - en.length, binary: en.map((_, i) => recs.every(q => q.v['e' + i] === 0 || q.v['e' + i] === 1)) } });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run('iv_2sls', input, { level: Number(level.toFixed(10)) }, unit, { group: -1, measure: y, id: where.id, unit: R.U.ucol }));
  }
  function g9Propensity(cols, L, ch, o, where) {
    const given = v => typeof v === 'string' && v.trim() !== '';
    if (!given(ch.psTreatment)) return refuse('ps_treatment_missing');
    const t = atCol(cols, ch.psTreatment), xs = g9Pick(cols, ch.psCovariates);
    if (!xs.length) return refuse('ps_covariates_missing');
    const gone = g9Gone(cols, [ch.psTreatment].concat(ch.psCovariates), [t].concat(xs)); if (gone) return gone;
    const all = [t].concat(xs);
    if (new Set(all).size !== all.length || (where.id >= 0 && all.includes(where.id)) || (where.holder >= 0 && all.includes(where.holder))) return refuse('g9_roles_repeat');
    if (xs.length > G9_MOST) return refuse('g9_too_many', { detail: { chosen: xs.length, most: G9_MOST } });
    if (ch.psEstimand !== 'ATE' && ch.psEstimand !== 'ATT') return refuse('ps_estimand_missing');
    if (!given(ch.psTreated)) return refuse('ps_treated_missing');
    const values = [{ key: 't', col: t, kind: 'text' }].concat(xs.map((j, i) => ({ key: 'x' + i, col: j, kind: 'number' })));
    const R = readRows(g9Clean(cols, new Set(xs)), L, ch, where, { design: [], values }); if (R.ok === false) return R;
    const X = R.X, recs = R.recs;
    if (severalRows(R)) return refuse('g9_rows_share_unit', { detail: { column: X.name(R.U.ucol) } });
    if (!recs.length) return refuse('g9_no_rows');
    const levels = [...new Set(recs.map(q => q.v.t))], clash = caseClash(levels); if (clash) return refuse('names_differ_only_in_case', { detail: { what: X.name(t), names: clash } });
    if (levels.length !== 2) return refuse('ps_treatment_levels', { detail: { column: X.name(t), levels: levels.length } });
    const treated = norm(ch.psTreated); if (!levels.includes(treated)) return refuse('ps_treated_not_present', { detail: { value: treated } });
    const other = levels.find(v => v !== treated), nT = recs.filter(q => q.v.t === treated).length;
    const input = { treatment: recs.map(q => (q.v.t === treated ? 1 : 0)), x: Object.fromEntries(xs.map((_, i) => ['c' + (i + 1), recs.map(q => q.v['x' + i])])) };
    if (R.U.ucol >= 0) input.unit = recs.map(q => q.u);
    const unit = Object.assign(unitFact(R, where, recs.length), { design: { treatment: X.name(t), treated, comparison: other, covariates: xs.map(j => X.name(j)), estimand: ch.psEstimand, counts: { treated: nT, comparison: recs.length - nT } } });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run('propensity_scores', input, { estimand: ch.psEstimand }, unit, { group: -1, measure: t, id: where.id, unit: R.U.ucol }));
  }
  /* the E-value: the numbers typed, never a column; every check here is the one rule for the page and the report */
  function g9EvalueCheck(ch) {
    const m = ch.evMeasure; if (!G9_MEASURES.includes(m)) return { reason: 'ev_measure_missing' };
    if (!g9Fin(ch.evEstimate)) return { reason: 'ev_estimate_missing' };
    const lo = g9Fin(ch.evLower), hi = g9Fin(ch.evUpper);
    if (m === 'smd') { if (!g9Fin(ch.evSe) || !(ch.evSe > 0)) return { reason: 'ev_se_missing' }; return null; }
    if (lo !== hi) return { reason: 'ev_one_limit' };
    if (!(ch.evEstimate > 0) || (lo && !(ch.evLower > 0))) return { reason: 'ev_ratio_not_positive' };
    if (lo && !(ch.evLower <= ch.evEstimate && ch.evEstimate <= ch.evUpper)) return { reason: 'ev_interval_not_around' };
    if (m !== 'rr' && ch.evRare !== 'yes' && ch.evRare !== 'no') return { reason: 'ev_rare_missing' };
    return null;
  }
  function g9Evalue(ch) {
    const bad = g9EvalueCheck(ch); if (bad) return refuse(bad.reason);
    const m = ch.evMeasure, input = { measure: m, estimate: ch.evEstimate }, options = {};
    if (m === 'smd') input.se = ch.evSe; else if (g9Fin(ch.evLower)) { input.lower = ch.evLower; input.upper = ch.evUpper; }
    if (m === 'or' || m === 'hr') options.rare = ch.evRare === 'yes';
    return { ok: true, id: 'e_value', input, options, unit: { level: 'one', column: null, n: 0, rows: 0, design: { measure: m, rare: m === 'or' || m === 'hr' ? ch.evRare === 'yes' : null, hasInterval: m !== 'smd' && g9Fin(ch.evLower) } },
      left: [], missing: [], columns: { group: -1, measure: -1, id: -1, unit: -1 }, notes: [], warnings: [], idName: '' };
  }
  /* ---- end of job stats-g9-s1 ---- */
  /* ---- job stats-g11-s1 (11 Dec 2026): rows 11.5, 11.9 and 11.4 of docs/STATS-LIST.md (families/labcounts.js; decisions: docs/jobs/g11-s1/DECISIONS.md) ----
     Counts and readings of a laboratory sample. Every number and column is the user's, chosen or typed on the "You chose" page, never read from the data or defaulted; rows are read from named
     columns or from a small table typed in a box (both at once refuse); a row with a missing value leaves out and is counted; every row is one plate, tube, square or standard of ONE sample:
       cfu_count       cfDilution, cfCounts (a whole number or TNTC), cfVolume (a column) or cfPlated (one number), cfUnit (ml or g), cfRange (25-250 or 30-300), cfTyped (lines: dilution, count[, volume])
       mpn             mpTubes, mpPositive, mpVolume (columns), mpUnit (ml or g), mpTyped (lines: tubes, positive, amount of sample in each tube)
       cell_counts     ccSquares (a column) or ccSquaresTyped, ccDilution; ccLive, ccDead; ccT1, ccN1, ccT2, ccN2 and ccTimeUnit (minutes, hours or days): each part only when its numbers are given
       od_calibration  odX, odY, odName (optional, names the unknowns), odScale (linear or log), or odTyped (lines: x, y) and odTypedUnknown (lines: name, reading or reading) */
  const G11 = ['cfu_count', 'mpn', 'cell_counts', 'od_calibration'], G11_TYPED_LINES = 200, G11_TYPED_CHARS = 5000;
  const g11Given = v => typeof v === 'string' && v.trim() !== '';
  const g11Text = v => (typeof v === 'string' && v.trim() !== '' ? v : '');
  const g11Fin = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e15;
  /* the sheet columns a test reads: any of its column picks means the sheet is read (and no typed rows are) */
  const G11_SHEET = { cfu_count: ['cfDilution', 'cfCounts', 'cfVolume'], mpn: ['mpTubes', 'mpPositive', 'mpVolume'], cell_counts: ['ccSquares'], od_calibration: ['odX', 'odY', 'odName'] };
  const g11NeedsSheet = ch => (G11_SHEET[ch.id] || []).some(k => g11Given(ch[k]));
  /* one item of a row: a whole number from min up to max; an amount above 0; a number; undefined when it is none of these (the caller refuses) */
  const G11_NUM = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
  const g11Whole = (min, max) => s => { const m = /^(\d{1,16})(?:\.0*)?$/.exec(s); if (m) { const v = Number(m[1]); return v >= min && v <= max ? v : { refuse: 'g11_out_of_range' }; } return G11_NUM.test(s) ? { refuse: 'g11_not_whole' } : undefined; };
  const g11Amount = s => { const v = num(s); return Number.isFinite(v) && v > 0 && v <= 1e6 ? v : undefined; };
  const g11Number = s => { const v = num(s); return Number.isFinite(v) && Math.abs(v) <= 1e15 ? v : undefined; };
  /* a dilution is the fraction of the sample in the plated liquid: 0.001, 1e-3, 1/1000 or 10^-3, above 0 and at most 1; a number above 1 is never read as "1 in N" */
  function g11Dilution(s) {
    let v = num(s), m;
    if (Number.isNaN(v) && (m = /^1\s*\/\s*(\d+(?:\.\d+)?)$/.exec(s))) v = Number(m[1]) > 0 ? 1 / Number(m[1]) : NaN;
    if (Number.isNaN(v) && (m = /^10\s*\^\s*-\s*(\d{1,3})$/.exec(s))) v = 1 / 10 ** Number(m[1]);
    if (Number.isNaN(v)) return /^\d+\s*:\s*\d+$/.test(s) ? { refuse: 'cf_dilution_form' } : undefined;
    if (v > 1) return { refuse: 'cf_dilution_above_one' };
    return v > 0 && v >= 1e-30 ? v : undefined;
  }
  /* a colony count: a whole number from 0, or TNTC (too numerous to count), kept as the word */
  const g11Count = s => { if (/^(tntc|tmtc|too many( to count)?)$/i.test(s)) return 'tntc'; const m = /^(\d{1,10})(?:\.0*)?$/.exec(s); if (m) return Number(m[1]) <= 1e9 ? Number(m[1]) : { refuse: 'g11_out_of_range' }; return G11_NUM.test(s) ? { refuse: 'cf_count_form' } : undefined; };
  /* typed lines to rows: items by commas, tabs or semicolons (a line with one item may use spaces); parse[i] reads item i; exactly parse.length items are needed */
  function g11Typed(text, parse) {
    const lines = String(text).split(/\r?\n/).map(l => l.trim()).filter(l => l !== ''), recs = [];
    if (lines.length > G11_TYPED_LINES) return refuse('g11_too_many_rows', { detail: { most: G11_TYPED_LINES } });
    for (const [i, l] of lines.entries()) {
      let t = l.split(/[\t,;]/).map(q => q.trim()).filter(q => q !== '');
      if (t.length === 1) t = l.split(/\s+/);
      if (t.length !== parse.length) return refuse('g11_typed_row', { detail: { line: i + 1, items: parse.length } });
      const v = [];
      for (const [k, f] of parse.entries()) { const x = f(t[k]); if (x === undefined) return refuse('g11_typed_row', { detail: { line: i + 1, items: parse.length } }); if (x && x.refuse) return refuse(x.refuse, { detail: { value: String(t[k]).slice(0, 40), line: i + 1 }, rows: [i] }); v.push(x); }
      recs.push({ r: i, v });
    }
    return { ok: true, recs };
  }
  /* the rows of chosen columns: a blank or NA leaves its row out (counted); a value of the wrong form refuses with its row */
  function g11Rows(cols, L, js, parse) {
    const X = sheetOf(g9Clean(cols, new Set(js)), L, { id: -1, holder: -1, group: -1, measure: -1 }), recs = [];
    for (let r = 0; r < X.rows; r++) {
      if (js.every(j => blank(cols[j].cells[r]))) continue;   /* a row with nothing in it; an NA is a missing value, counted, not an empty row */
      const mk = js.map(j => X.marked(r, j)).find(Boolean);
      if (mk) { X.leave(mk.why ? String(mk.why) : 'left_out', r); continue; }
      const bj = js.find(j => blank(X.cell(j, r))); if (bj !== undefined) { X.leave(X.blankWhy(r, bj), r); continue; }
      const v = [];
      for (let i = 0; i < js.length; i++) { const raw = String(X.cell(js[i], r)).trim(), x = parse[i](raw); if (x === undefined) return X.bad('values_not_numbers', js[i], r, raw); if (x && x.refuse) return X.bad(x.refuse, js[i], r, raw); v.push(x); }
      recs.push({ r, v });
    }
    return { ok: true, X, recs };
  }
  const g11Level = o => Number((1 - (typeof o.alpha === 'number' && o.alpha > 0 && o.alpha < 0.5 ? o.alpha : 0.05)).toFixed(10));
  /* the run: of a sheet (its left-out rows counted) or of typed rows (nothing left out) */
  function g11Out(X, id, input, options, unit) {
    if (X) { if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' }); return done(X, X.run(id, input, options, unit, { group: -1, measure: -1, id: -1, unit: -1 })); }
    return { ok: true, id, input, options, unit, left: [], missing: [], columns: { group: -1, measure: -1, id: -1, unit: -1 }, notes: [], warnings: [], idName: '' };
  }
  /* the rows of the columns picked, or of the typed text, by the parsers; the column picks are names, each a column of its own */
  function g11Read(cols, L, ch, names, parse, typedKey) {
    const typed = g11Text(ch[typedKey]);
    if (!typed) {
      const js = names.map(k => atCol(cols, ch[k])), gone = g9Gone(cols, names.map(k => ch[k]), js); if (gone) return gone;
      if (new Set(js).size !== js.length) return refuse('g9_roles_repeat');
      return g11Rows(cols, L, js, parse);
    }
    const t = g11Typed(typed, parse); return t.ok === false ? t : { ok: true, X: null, recs: t.recs };
  }
  function g11Family(cols, L, ch, o) {
    const sheet = g11NeedsSheet(ch), typed = ch.id === 'cell_counts' ? g11Text(ch.ccSquaresTyped) : ch.id === 'od_calibration' ? g11Text(ch.odTyped) + g11Text(ch.odTypedUnknown) : g11Text(ch[{ cfu_count: 'cfTyped', mpn: 'mpTyped' }[ch.id]]);
    if (sheet && typed) return refuse('g11_both');
    if (['cfTyped', 'mpTyped', 'ccSquaresTyped', 'odTyped', 'odTypedUnknown'].some(k => g11Text(ch[k]).length > G11_TYPED_CHARS)) return refuse('g11_typed_too_long', { detail: { most: G11_TYPED_CHARS } });
    if (sheet && !cols) return refuse('bad_input', { detail: 'cols' });
    return ch.id === 'cfu_count' ? g11Cfu(cols, L, ch, o, sheet) : ch.id === 'mpn' ? g11Mpn(cols, L, ch, o, sheet) : ch.id === 'cell_counts' ? g11Cell(cols, L, ch, o, sheet) : g11Od(cols, L, ch, o, sheet);
  }
  function g11Cfu(cols, L, ch, o, sheet) {
    const range = ch.cfRange === '25-250' ? [25, 250] : ch.cfRange === '30-300' ? [30, 300] : null;
    if (!range) return refuse('cf_range_missing');
    if (ch.cfUnit !== 'ml' && ch.cfUnit !== 'g') return refuse('cf_unit_missing');
    const plated = g11Fin(ch.cfPlated) ? ch.cfPlated : null;
    if (plated !== null && !(plated > 0 && plated <= 1e6)) return refuse('cf_plated_bad');
    const withVol = sheet ? g11Given(ch.cfVolume) : plated === null;
    if (sheet && g11Given(ch.cfVolume) && plated !== null) return refuse('cf_volume_twice');
    if (!withVol && plated === null) return refuse('cf_volume_missing');
    if (sheet && !g11Given(ch.cfDilution)) return refuse('cf_dilution_column_missing');
    if (sheet && !g11Given(ch.cfCounts)) return refuse('cf_counts_column_missing');
    if (!sheet && !g11Text(ch.cfTyped)) return refuse('cf_rows_missing');
    const parse = [g11Dilution, g11Count].concat(withVol ? [g11Amount] : []), R = g11Read(cols, L, ch, ['cfDilution', 'cfCounts'].concat(sheet && withVol ? ['cfVolume'] : []), parse, 'cfTyped');
    if (R.ok === false) return R;
    if (!R.recs.length) return refuse('g11_no_rows');
    if (R.recs.length > 1000) return refuse('g11_too_many_rows', { detail: { most: 1000 } });
    const plates = R.recs.map(q => ({ dilution: q.v[0], count: q.v[1], volume: withVol ? q.v[2] : plated })), byDil = new Map();
    const volOf = new Map();
    for (const p of plates) { if (!byDil.has(p.dilution)) { byDil.set(p.dilution, []); volOf.set(p.dilution, []); } byDil.get(p.dilution).push(p.count); volOf.get(p.dilution).push(p.volume); }
    const dilutions = [...byDil.entries()].sort((a, b) => b[0] - a[0]).map(([d, c]) => ({ dilution: d, counts: c, volumes: volOf.get(d) }));
    const platedAll = plates.filter(p => p.count !== 'tntc').reduce((t, p) => t + p.volume * p.dilution, 0);
    const unit = { level: 'one', column: null, n: plates.length, rows: plates.length, design: { unit: ch.cfUnit, range, plated: withVol ? null : plated, typed: !sheet, dilutions, platedAll, level: g11Level(o) } };
    return g11Out(R.X, 'cfu_count', { plates }, { range, level: g11Level(o) }, unit);
  }
  function g11Mpn(cols, L, ch, o, sheet) {
    if (ch.mpUnit !== 'ml' && ch.mpUnit !== 'g') return refuse('mp_unit_missing');
    if (sheet && !['mpTubes', 'mpPositive', 'mpVolume'].every(k => g11Given(ch[k]))) return refuse('mp_column_missing');
    if (!sheet && !g11Text(ch.mpTyped)) return refuse('mp_rows_missing');
    const R = g11Read(cols, L, ch, ['mpTubes', 'mpPositive', 'mpVolume'], [g11Whole(1, 1e6), g11Whole(0, 1e6), g11Amount], 'mpTyped');
    if (R.ok === false) return R;
    if (!R.recs.length) return refuse('g11_no_rows');
    if (R.recs.length > 100) return refuse('g11_too_many_rows', { detail: { most: 100 } });
    const bad = R.recs.find(q => q.v[1] > q.v[0]); if (bad) return refuse('mp_positive_above_tubes', { rows: [bad.r], detail: { tubes: bad.v[0], positive: bad.v[1] } });
    const tubes = R.recs.reduce((s, q) => s + q.v[0], 0), pos = R.recs.reduce((s, q) => s + q.v[1], 0);
    if (tubes > 1e5) return refuse('mp_too_many_tubes');
    const levels = R.recs.map(q => ({ tubes: q.v[0], positive: q.v[1], volume: q.v[2] }));
    const unit = { level: 'one', column: null, n: tubes, rows: levels.length, design: { unit: ch.mpUnit, typed: !sheet, levels: levels.map(q => Object.assign({}, q)), tubes, positive: pos } };
    return g11Out(R.X, 'mpn', { levels }, { level: g11Level(o) }, unit);
  }
  /* the parts of the cell counts: each only when its numbers are given; a part half given refuses (never ignored) */
  function g11Cell(cols, L, ch, o, sheet) {
    const hasSq = sheet || !!g11Text(ch.ccSquaresTyped), has = v => v !== undefined && v !== null, hasVia = has(ch.ccLive) || has(ch.ccDead), T = ['ccT1', 'ccN1', 'ccT2', 'ccN2'], hasCnt = T.some(k => has(ch[k]));
    if (!hasSq && has(ch.ccDilution)) return refuse('cc_squares_missing');
    if (!hasSq && !hasVia && !hasCnt) return refuse('cc_nothing');
    const input = {}; let X = null, squares = 0, cells = 0;
    if (hasSq) {
      if (!g11Fin(ch.ccDilution) || !(ch.ccDilution > 0) || ch.ccDilution > 1e6) return refuse(!has(ch.ccDilution) ? 'cc_dilution_missing' : 'cc_dilution_bad');
      if (!sheet && /\d,\d/.test(g11Text(ch.ccSquaresTyped))) return refuse('cc_decimal_comma');
      const R = sheet ? g11Read(cols, L, ch, ['ccSquares'], [g11Whole(0, 1e7)], 'ccSquaresTyped') : g11Typed(g11Text(ch.ccSquaresTyped).replace(/[\s,;]+/g, '\n'), [g11Whole(0, 1e7)]);
      if (R.ok === false) return R;
      if (!R.recs.length) return refuse('g11_no_rows');
      if (R.recs.length > 1000) return refuse('g11_too_many_rows', { detail: { most: 1000 } });
      X = R.X || null; input.squares = R.recs.map(q => q.v[0]); input.dilution = ch.ccDilution; squares = input.squares.length; cells = input.squares.reduce((s, v) => s + v, 0);
    }
    if (hasVia) {
      if (!(Number.isInteger(ch.ccLive) && Number.isInteger(ch.ccDead) && ch.ccLive >= 0 && ch.ccDead >= 0 && ch.ccLive + ch.ccDead > 0)) return refuse('cc_live_dead_bad');
      input.live = ch.ccLive; input.dead = ch.ccDead;
    }
    if (hasCnt) {
      if (!T.every(k => g11Fin(ch[k]))) return refuse('cc_counts_incomplete');
      if (ch.ccTimeUnit !== 'minutes' && ch.ccTimeUnit !== 'hours' && ch.ccTimeUnit !== 'days') return refuse('cc_time_unit_missing');
      if (!(ch.ccT2 > ch.ccT1)) return refuse('cc_times_order');
      if (!(ch.ccN1 > 0 && ch.ccN2 > 0)) return refuse('cc_counts_bad');
      if (ch.ccN1 === ch.ccN2) return refuse('cc_counts_equal');
      input.counts = { t1: ch.ccT1, n1: ch.ccN1, t2: ch.ccT2, n2: ch.ccN2 };
    }
    const unit = { level: 'one', column: null, n: squares, rows: squares, design: { concentration: hasSq, viability: hasVia, doubling: hasCnt, timeUnit: hasCnt ? ch.ccTimeUnit : null, squares, cells, squareCounts: hasSq ? input.squares.slice() : [], typed: hasSq && !sheet } };
    return g11Out(X, 'cell_counts', input, { level: g11Level(o) }, unit);
  }
  /* the line: standards, and unknowns by name (the same name is one sample read in several wells); a reading with no concentration and no name is left out, never read as an unknown */
  function g11Od(cols, L, ch, o, sheet) {
    if (ch.odScale !== 'linear' && ch.odScale !== 'log') return refuse('od_scale_missing');
    const xs = [], ys = [], unk = new Map(), order = [];
    let tooMany = false;
    const add = (name, v) => { const k = norm(name) === '' ? null : norm(name); if (k === null) { order.push({ name: null, values: [v] }); return; } if (!unk.has(k)) { unk.set(k, { name: String(name).trim(), values: [] }); order.push(unk.get(k)); } if (unk.get(k).values.length >= 200) tooMany = true; else unk.get(k).values.push(v); };
    let X = null, xName = '', yName = '';
    if (sheet) {
      if (!g11Given(ch.odX)) return refuse('od_x_missing');
      if (!g11Given(ch.odY)) return refuse('od_y_missing');
      const names = ['odX', 'odY'].concat(g11Given(ch.odName) ? ['odName'] : []), js = names.map(k => atCol(cols, ch[k])), gone = g9Gone(cols, names.map(k => ch[k]), js); if (gone) return gone;
      if (new Set(js).size !== js.length) return refuse('g9_roles_repeat');
      const [jx, jy, jn = -1] = js;
      X = sheetOf(g9Clean(cols, new Set([jx, jy])), L, { id: -1, holder: -1, group: -1, measure: -1 }); xName = X.name(jx); yName = X.name(jy);
      for (let r = 0; r < X.rows; r++) {
        const cx = X.cell(jx, r), cy = X.cell(jy, r), cn = jn >= 0 ? X.cell(jn, r) : '';
        if (blank(cols[jx].cells[r]) && blank(cols[jy].cells[r]) && blank(cn)) continue;
        const mk = js.map(j => X.marked(r, j)).find(Boolean); if (mk) { X.leave(mk.why ? String(mk.why) : 'left_out', r); continue; }
        if (blank(cy)) { X.leave(X.blankWhy(r, jy), r); continue; }
        const y = g11Number(String(cy).trim()); if (y === undefined) return X.bad('values_not_numbers', jy, r, cy);
        if (blank(cx)) { if (jn >= 0 && !blank(cn)) add(String(cn), y); else X.leave(X.blankWhy(r, jx), r); continue; }
        const x = g11Number(String(cx).trim()); if (x === undefined) return X.bad('values_not_numbers', jx, r, cx);
        xs.push(x); ys.push(y);
      }
    } else {
      const s = g11Text(ch.odTyped), t = g11Typed(s, [g11Number, g11Number]); if (t.ok === false) return t;
      for (const q of t.recs) { xs.push(q.v[0]); ys.push(q.v[1]); }
      const u = g11Text(ch.odTypedUnknown);
      if (u) {
        const lines = u.split(/\r?\n/).map(l => l.trim()).filter(l => l !== '');
        if (lines.length > G11_TYPED_LINES) return refuse('g11_too_many_rows', { detail: { most: G11_TYPED_LINES } });
        for (const [i, l] of lines.entries()) {
          const t2 = l.split(/[\t,;]/).map(q => q.trim()).filter(q => q !== ''), v = g11Number(t2[t2.length - 1] || '');
          if (t2.length > 2 && !/[\t;]/.test(l) && /\d,\d/.test(l)) return refuse('od_decimal_comma', { detail: { line: i + 1 } });
          if (t2.length < 1 || t2.length > 2 || v === undefined) return refuse('g11_typed_row', { detail: { line: i + 1, items: 2 } });
          if (t2.length === 2 && G11_NUM.test(t2[0]) && !/[\t;]/.test(l)) return refuse('od_decimal_comma', { detail: { line: i + 1 } });
          add(t2.length === 2 ? t2[0] : '', v);
        }
      }
    }
    if (tooMany) return refuse('g11_too_many_rows', { detail: { most: 200 } });
    if (xs.length > 1000) return refuse('g11_too_many_rows', { detail: { most: 1000 } });
    if (!xs.length) return refuse('g11_no_rows');
    if (order.length > 500) return refuse('g11_too_many_rows', { detail: { most: 500 } });
    const used = new Set(order.filter(q => q.name !== null).map(q => norm(q.name).toLowerCase())); let nk = 1;
    for (const q of order) if (q.name === null) { while (used.has('sample ' + nk)) nk++; q.name = 'Sample ' + nk; used.add('sample ' + nk); }
    const clash = caseClash(order.map(q => q.name)); if (clash) return refuse('names_differ_only_in_case', { detail: { names: clash } });
    const unknowns = order.map(q => ({ name: q.name, values: q.values.slice() })), wells = unknowns.reduce((s, q) => s + q.values.length, 0);
    const unit = { level: 'one', column: null, n: xs.length, rows: xs.length + wells, design: { scale: ch.odScale, xName, yName, typed: !sheet, unknowns: unknowns.map(q => ({ name: q.name, m: q.values.length })) } };
    return g11Out(X, 'od_calibration', { x: xs, y: ys, unknowns }, { level: g11Level(o), scale: ch.odScale }, unit);
  }
  /* ---- end of job stats-g11-s1 ---- */
  /* ---- job stats-g11-s2 (11 Dec 2026): rows 11.2, 11.3, 11.7 and 11.8 of docs/STATS-LIST.md (families/assays.js; decisions: docs/jobs/g11-s2/DECISIONS.md) ----
     Plates and qPCR. Every choice is the user's, chosen or typed on the "You chose" page, never read from the data or from a well's position; rows are read from named columns or from text typed
     in a box (both at once refuse); a row with a missing value leaves out and is counted; the wells of one dilution or one sample are replicates, never independent units:
       plate_quality    a list (plWell, plValue, plRole with the words plPosLabel, plNegLabel, plSampleLabel, plBlankLabel; plSize) or a typed grid (plGrid with the wells of each role plPosWells, plNegWells,
                        plBlankWells and plRest: sample or none); at least 3 positive and 3 negative control wells
       b_score          a list (plWell, plValue, plPlate, plRole as above) or a typed grid; plNoControls (yes) or the roles that leave controls and blanks out of the polish; bsScale (mad or mad_normal)
       qpcr_efficiency  qeQty and qeCq (columns) or qeTyped (lines: amount, Cq), qeScale (amount or log10); each dilution is one point, at the mean Cq of its wells
       qpcr_normalise   qnSample, qnGroup, qnGene, qnCq or qnTyped (lines: sample, group, gene, Cq); qnTarget, qnRef1 to qnRef3, qnControl; qnEff (assumed or typed) with qnEffTyped (lines: gene, per cent) */
  const G11B = ['plate_quality', 'b_score', 'qpcr_efficiency', 'qpcr_normalise'];
  const G11B_SHEET = { plate_quality: ['plWell', 'plValue', 'plRole', 'plPlate'], b_score: ['plWell', 'plValue', 'plRole', 'plPlate'], qpcr_efficiency: ['qeQty', 'qeCq'], qpcr_normalise: ['qnSample', 'qnGroup', 'qnGene', 'qnCq'] };
  const G11B_TYPED = { plate_quality: ['plGrid'], b_score: ['plGrid'], qpcr_efficiency: ['qeTyped'], qpcr_normalise: ['qnTyped'] };
  const G11B_BOXES = ['plGrid', 'plPosWells', 'plNegWells', 'plBlankWells', 'qeTyped', 'qnTyped', 'qnEffTyped'];
  const G11B_SIZES = { '6': [2, 3], '12': [3, 4], '24': [4, 6], '48': [6, 8], '96': [8, 12], '384': [16, 24], '1536': [32, 48] };
  const G11B_WELLS = 20000, G11B_PLATES = 50, G11B_EMPTY = 0.2, G11B_MAP = 1536, G11B_TABLE = 400;
  const g11bNeedsSheet = ch => (G11B_SHEET[ch.id] || []).some(k => g11Given(ch[k]));
  const g11bMean = a => a.reduce((s, v) => s + v, 0) / a.length;
  /* a well id: one letter or two (A to AF, 32 rows) and a number from 1 to 48: A1, A01, a12 */
  function g11bWell(s) {
    const m = /^([A-Za-z]{1,2})\s*0*(\d{1,2})$/.exec(String(s).trim()); if (!m) return undefined;
    const t = m[1].toUpperCase(), row = t.length === 1 ? t.charCodeAt(0) - 64 : (t.charCodeAt(0) - 64) * 26 + (t.charCodeAt(1) - 64), column = Number(m[2]);
    return row >= 1 && row <= 32 && column >= 1 && column <= 48 ? { row, column } : undefined;
  }
  /* a typed line with a comma between two digits and no tab or semicolon may hold a decimal comma: refused, never converted */
  const g11bComma = text => { const lines = String(text).split(/\r?\n/); for (let i = 0; i < lines.length; i++) if (!/[\t;]/.test(lines[i]) && /\d,\d/.test(lines[i])) return refuse('g11b_decimal_comma', { detail: { line: i + 1 } }); return null; };
  /* a plate pasted as a grid: one line a plate row, items by tabs or semicolons (an empty item is an empty well) or by commas followed by a space or by spaces (NA or - for an empty well) */
  function g11bGrid(text) {
    const lines = String(text).split(/\r?\n/).filter(l => l.trim() !== '' || /[\t;]/.test(l)), tabbed = /[\t;]/.test(text), values = []; let width = -1;
    if (!lines.length) return refuse('pl_grid_empty');
    if (lines.length > 32) return refuse('pl_grid_big');
    for (const [i, l] of lines.entries()) {
      if (!tabbed && /\d,\d/.test(l)) return refuse('g11b_decimal_comma', { detail: { line: i + 1 } });
      const items = tabbed ? l.split(/[\t;]/).map(s => s.trim()) : l.trim().split(/\s*,\s*|\s+/);
      if (items.length > 48) return refuse('pl_grid_big');
      if (width < 0) width = items.length; else if (items.length !== width) return refuse('pl_grid_shape', { detail: { line: i + 1, items: width } });
      const row = [];
      for (const s of items) { if (s === '' || MISSING_PV.test(s)) { row.push(null); continue; } const v = g11Number(s); if (v === undefined) return refuse('pl_grid_item', { detail: { line: i + 1, value: s.slice(0, 40) } }); row.push(v); }
      values.push(row);
    }
    return { ok: true, rows: values.length, cols: width, values };
  }
  /* the wells of one role typed as cells or blocks: A1, A1:H1, B2:D4; the keys are row * 100 + column */
  function g11bRanges(text, nR, nC) {
    const keys = new Set(), toks = String(text || '').split(/[\s,;]+/).filter(Boolean);
    if (toks.length > 200) return refuse('g11_too_many_rows', { detail: { most: 200 } });
    for (const tok of toks) {
      const m = /^([A-Za-z]{1,2}\d{1,3})(?::([A-Za-z]{1,2}\d{1,3}))?$/.exec(tok), a = m ? g11bWell(m[1]) : undefined, b = m ? (m[2] ? g11bWell(m[2]) : a) : undefined;
      if (!a || !b) return refuse('pl_range_form', { detail: { value: tok.slice(0, 40) } });
      const r0 = Math.min(a.row, b.row), r1 = Math.max(a.row, b.row), c0 = Math.min(a.column, b.column), c1 = Math.max(a.column, b.column);
      if (r1 > nR || c1 > nC) return refuse('pl_range_outside', { detail: { value: tok.slice(0, 40) } });
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) keys.add(r * 100 + c);
    }
    return { ok: true, keys: [...keys] };
  }
  const g11bRowName = r => (r <= 26 ? String.fromCharCode(64 + r) : 'A' + String.fromCharCode(64 + r - 26));
  function g11bFamily(cols, L, ch, o) {
    const sheet = g11bNeedsSheet(ch), typed = G11B_TYPED[ch.id].some(k => g11Text(ch[k]));
    if (sheet && typed) return refuse('g11_both');
    if (G11B_BOXES.some(k => g11Text(ch[k]).length > G11_TYPED_CHARS)) return refuse('g11_typed_too_long', { detail: { most: G11_TYPED_CHARS } });
    if (sheet && !cols) return refuse('bad_input', { detail: 'cols' });
    if (ch.id === 'qpcr_efficiency' || ch.id === 'qpcr_normalise') for (const k of ['qeTyped', 'qnTyped', 'qnEffTyped']) { const c = g11bComma(g11Text(ch[k])); if (c) return c; }
    return ch.id === 'qpcr_efficiency' ? g11bEff(cols, L, ch, o, sheet) : ch.id === 'qpcr_normalise' ? g11bNorm(cols, L, ch, o, sheet) : g11bPlate(cols, L, ch, o, sheet);
  }
  /* ---- a plate: plate_quality and b_score ---- */
  function g11bPlate(cols, L, ch, o, sheet) {
    const quality = ch.id === 'plate_quality', wells = [], seen = new Set(), plates = new Map();
    if (!quality && ch.bsScale !== 'mad' && ch.bsScale !== 'mad_normal') return refuse('bs_scale_missing');
    let X = null, valueName = '', nR = 0, nC = 0, unused = 0;
    const plateOf = name => { if (!plates.has(name)) plates.set(name, { name, rows: 0, cols: 0, wells: [] }); return plates.get(name); };
    if (sheet) {
      const hasRole = g11Given(ch.plRole);
      if (!g11Given(ch.plWell)) return refuse('pl_well_column_missing');
      if (!g11Given(ch.plValue)) return refuse('pl_value_column_missing');
      if (quality && g11Given(ch.plPlate)) return refuse('pl_one_plate');
      if (quality && !hasRole) return refuse('pl_role_column_missing');
      if (!quality && !hasRole && ch.plNoControls !== 'yes') return refuse('bs_controls_missing');
      if (quality && !G11B_SIZES[ch.plSize]) return refuse('pl_size_missing');
      const rmap = new Map();
      if (hasRole) {
        const lab = { positive: ch.plPosLabel, negative: ch.plNegLabel, sample: ch.plSampleLabel, blank: ch.plBlankLabel };
        for (const [role, v] of Object.entries(lab)) if (g11Given(v)) { const k = norm(v); if (rmap.has(k)) return refuse('pl_role_label_twice', { detail: { value: k.slice(0, 40) } }); rmap.set(k, role); }
        if (quality && !(g11Given(ch.plPosLabel) && g11Given(ch.plNegLabel))) return refuse('pl_control_labels_missing');
        if (!quality && !g11Given(ch.plSampleLabel)) return refuse('pl_sample_label_missing');
      }
      const names = ['plWell', 'plValue'].concat(hasRole ? ['plRole'] : [], !quality && g11Given(ch.plPlate) ? ['plPlate'] : []), js = names.map(k => atCol(cols, ch[k])), gone = g9Gone(cols, names.map(k => ch[k]), js); if (gone) return gone;
      if (new Set(js).size !== js.length) return refuse('g9_roles_repeat');
      const [jw, jv, jr = -1, jp = -1] = hasRole ? js : [js[0], js[1], -1, js[2] === undefined ? -1 : js[2]];
      X = sheetOf(g9Clean(cols, new Set([jv])), L, { id: -1, holder: -1, group: -1, measure: -1 }); valueName = X.name(jv);
      if (quality) { [nR, nC] = G11B_SIZES[ch.plSize]; plateOf(''); }
      for (let r = 0; r < X.rows; r++) {
        const cw = X.cell(jw, r), cv = X.cell(jv, r), cr = jr >= 0 ? X.cell(jr, r) : '', cp = jp >= 0 ? X.cell(jp, r) : '';
        if (blank(cols[jw].cells[r]) && blank(cols[jv].cells[r]) && blank(cr) && blank(cp)) continue;
        const mk = js.map(j => X.marked(r, j)).find(Boolean); if (mk) { X.leave(mk.why ? String(mk.why) : 'left_out', r); continue; }
        if (blank(cw)) { X.leave(X.blankWhy(r, jw), r); continue; }
        if (jr >= 0 && blank(cr)) { X.leave(X.blankWhy(r, jr), r); continue; }
        if (jp >= 0 && blank(cp)) { X.leave(X.blankWhy(r, jp), r); continue; }
        const wc = g11bWell(String(cw)); if (!wc) return X.bad('pl_well_form', jw, r, cw);
        const role = hasRole ? rmap.get(norm(cr)) : 'sample'; if (!role) return X.bad('pl_role_unknown', jr, r, cr);
        const pn = jp >= 0 ? norm(String(cp)) : ''; if (pn.length > 200) return X.bad('g11_out_of_range', jp, r, cp);
        if (quality && (wc.row > nR || wc.column > nC)) return X.bad('pl_well_outside', jw, r, cw);
        const key = pn + '|' + wc.row * 100 + wc.column; if (seen.has(key)) return X.bad('pl_well_repeated', jw, r, cw); seen.add(key);
        let v = null; if (blank(cv)) X.leave(X.blankWhy(r, jv), r); else { v = g11Number(String(cv).trim()); if (v === undefined) return X.bad('values_not_numbers', jv, r, cv); }
        const P = plateOf(pn); P.rows = Math.max(P.rows, wc.row); P.cols = Math.max(P.cols, wc.column); P.wells.push({ row: wc.row, column: wc.column, value: v, role });
        wells.push({ plate: pn, row: wc.row, column: wc.column, value: v, role });
        if (wells.length > G11B_WELLS) return refuse('g11_too_many_rows', { detail: { most: G11B_WELLS } });
      }
    } else {
      const text = g11Text(ch.plGrid); if (!text) return refuse('pl_rows_missing');
      const g = g11bGrid(text); if (g.ok === false) return g;
      nR = g.rows; nC = g.cols;
      const at = new Map();
      for (const [role, k] of [['positive', 'plPosWells'], ['negative', 'plNegWells'], ['blank', 'plBlankWells']]) {
        const t = g11bRanges(g11Text(ch[k]), nR, nC); if (t.ok === false) return t;
        for (const key of t.keys) { if (at.has(key)) return refuse('pl_role_twice', { detail: { value: g11bRowName(Math.floor(key / 100)) + (key % 100) } }); at.set(key, role); }
      }
      const noControls = !quality && ch.plNoControls === 'yes';
      if (quality && ch.plRest !== 'sample' && ch.plRest !== 'none') return refuse('pl_rest_missing');
      if (!quality && !noControls && !at.size) return refuse('bs_controls_missing');
      if (!quality && !noControls && ch.plRest !== 'sample') return refuse('pl_rest_missing');
      const P = plateOf('');
      for (let r = 1; r <= nR; r++) for (let c = 1; c <= nC; c++) {
        const role = at.get(r * 100 + c) || (noControls || ch.plRest === 'sample' ? 'sample' : 'unused'), v = g.values[r - 1][c - 1];
        if (role === 'unused') { unused++; continue; }
        P.rows = nR; P.cols = nC; P.wells.push({ row: r, column: c, value: v, role }); wells.push({ plate: '', row: r, column: c, value: v, role });
      }
    }
    if (!wells.length) return refuse('g11_no_rows');
    const empty = wells.filter(w => w.value === null).length, blankN = wells.filter(w => w.role === 'blank').length;
    if (quality) {
      const used = wells.filter(w => w.value !== null && w.role !== 'blank'), cnt = r => used.filter(w => w.role === r).length;
      if (cnt('positive') < 3 || cnt('negative') < 3) return refuse('pl_controls_few', { detail: { positive: cnt('positive'), negative: cnt('negative') } });
      const map = wells.filter(w => w.value !== null).map(w => [w.row, w.column, w.value, { positive: 1, negative: 2, sample: 3, blank: 4 }[w.role], -1]);
      const unit = { level: 'one', column: null, n: used.length, rows: wells.length, design: { kind: 'plate', plates: 1, layout: [nR, nC], positive: cnt('positive'), negative: cnt('negative'), sample: cnt('sample'), blank: blankN, empty: wells.filter(w => w.value === null && w.role !== 'blank').length, unused, typed: !sheet, valueName, map } };
      return g11Out(X, 'plate_quality', { wells: used.map(w => ({ row: w.row, column: w.column, value: w.value, role: w.role })) }, { rows: nR, columns: nC }, unit);
    }
    if (plates.size > G11B_PLATES) return refuse('g11_too_many_rows', { detail: { most: G11B_PLATES } });
    const clash = caseClash([...plates.keys()].filter(k => k !== '')); if (clash) return refuse('names_differ_only_in_case', { detail: { names: clash } });
    const info = [], scoredAll = [], map = [], table = []; let k = 0, excl = 0, emptyAll = 0;
    for (const P of plates.values()) {
      const sc = P.wells.filter(w => w.role === 'sample' && w.value !== null), ex = P.wells.filter(w => w.role !== 'sample').length, total = P.rows * P.cols, em = total - ex - sc.length, label = P.name || '';
      if (!sc.length || new Set(sc.map(w => w.row)).size < 3 || new Set(sc.map(w => w.column)).size < 3) return refuse('bs_plate_small', { detail: { plate: label.slice(0, 40) } });
      if (em > G11B_EMPTY * (total - ex)) return refuse('bs_too_empty', { detail: { plate: label.slice(0, 40), empty: em, of: total - ex } });
      info.push({ name: label, rows: P.rows, cols: P.cols, scored: sc.length, excluded: ex, empty: em }); excl += ex; emptyAll += em;
      for (const w of P.wells) {
        const sc1 = w.role === 'sample' && w.value !== null, idx = sc1 ? k++ : -1;
        if (sc1) { scoredAll.push({ plate: label || undefined, row: w.row, column: w.column, value: w.value }); if (table.length < G11B_TABLE) table.push([info.length - 1, w.row, w.column, w.value]); }
        if (info.length === 1 && w.value !== null && map.length < G11B_MAP) map.push([w.row, w.column, w.value, { positive: 1, negative: 2, sample: 3, blank: 4 }[w.role], idx]);
      }
    }
    const unit = { level: 'one', column: null, n: scoredAll.length, rows: wells.length, design: { kind: 'bscore', plates: info, scale: ch.bsScale, typed: !sheet, valueName, excluded: excl, empty: emptyAll, unused, map, table, named: plates.size > 1 || (info[0] && info[0].name !== '') } };
    return g11Out(X, 'b_score', { wells: scoredAll.map(w => (w.plate === undefined ? { row: w.row, column: w.column, value: w.value } : w)) }, { scale: ch.bsScale, maxIterations: 10, tolerance: 0.01 }, unit);
  }
  /* ---- qPCR: the Cq of a well, or none (a gene not detected) ---- */
  const G11B_ND = /^(undetermined|undet|no ct|no cq|nd)$/i;
  const g11bCq = s => { if (G11B_ND.test(s)) return 'nd'; const v = g11Number(s); if (v === undefined) return undefined; return v > 0 && v <= 100 ? v : { refuse: 'qe_cq_range' }; };
  const g11bName = s => { const t = norm(s); return t === '' ? undefined : t.length <= 200 ? t : { refuse: 'g11_out_of_range' }; };
  function g11bEff(cols, L, ch, o, sheet) {
    if (ch.qeScale !== 'amount' && ch.qeScale !== 'log10') return refuse('qe_scale_missing');
    if (sheet && !g11Given(ch.qeQty)) return refuse('qe_qty_column_missing');
    if (sheet && !g11Given(ch.qeCq)) return refuse('qe_cq_column_missing');
    if (!sheet && !g11Text(ch.qeTyped)) return refuse('qe_rows_missing');
    const log = ch.qeScale === 'log10', amount = s => { const v = g11Number(s); if (v === undefined) return undefined; return !log && !(v > 0) ? { refuse: 'qe_amount_not_positive' } : v; };
    const R = g11Read(cols, L, ch, ['qeQty', 'qeCq'], [amount, g11bCq], 'qeTyped'); if (R.ok === false) return R;
    if (!R.recs.length) return refuse('g11_no_rows');
    if (R.recs.length > 2000) return refuse('g11_too_many_rows', { detail: { most: 2000 } });
    const by = new Map(); let nd = 0;
    for (const q of R.recs) { if (!by.has(q.v[0])) by.set(q.v[0], { amount: q.v[0], cqs: [], nd: 0 }); const l = by.get(q.v[0]); if (q.v[1] === 'nd') { l.nd++; nd++; } else l.cqs.push(q.v[1]); }
    const all = [...by.values()].sort((a, b) => a.amount - b.amount), levels = all.filter(l => l.cqs.length), dropped = all.filter(l => !l.cqs.length).length;
    if (levels.length < 3) return refuse('qe_dilutions_few', { detail: { levels: levels.length } });
    const sdOf = a => { if (a.length < 2) return null; const m = g11bMean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / (a.length - 1)); };
    const x = levels.map(l => l.amount), y = levels.map(l => g11bMean(l.cqs)), wellsUsed = levels.reduce((s, l) => s + l.cqs.length, 0);
    const wx = [], wy = []; for (const l of levels) for (const c of l.cqs) { wx.push(log ? l.amount : Math.log10(l.amount)); wy.push(c); }
    const noDet = all.filter(l => l.nd).map(l => l.amount), unit = { level: 'one', column: null, n: levels.length, rows: wellsUsed, design: { kind: 'eff', scale: ch.qeScale, typed: !sheet, wells: wellsUsed, nd, dropped, ndLowest: noDet.length ? noDet[0] : null, wx, wy,
      levels: levels.map(l => ({ amount: l.amount, wells: l.cqs.length, nd: l.nd, mean: g11bMean(l.cqs), sd: sdOf(l.cqs) })) } };
    return g11Out(R.X, 'qpcr_efficiency', log ? { log10Quantity: x, cq: y } : { quantity: x, cq: y }, { level: g11Level(o) }, unit);
  }
  function g11bNorm(cols, L, ch, o, sheet) {
    const refs = ['qnRef1', 'qnRef2', 'qnRef3'].filter(k => g11Given(ch[k])).map(k => norm(ch[k]));
    if (!g11Given(ch.qnTarget)) return refuse('qn_target_missing');
    if (!refs.length) return refuse('qn_refs_missing');
    if (!g11Given(ch.qnControl)) return refuse('qn_control_missing');
    if (ch.qnEff !== 'assumed' && ch.qnEff !== 'typed') return refuse('qn_eff_missing');
    const target = norm(ch.qnTarget), control = norm(ch.qnControl);
    if (new Set(refs).size !== refs.length) return refuse('qn_reference_twice');
    if (refs.includes(target)) return refuse('qn_target_is_reference', { detail: { value: target.slice(0, 40) } });
    if (sheet && !['qnSample', 'qnGroup', 'qnGene', 'qnCq'].every(k => g11Given(ch[k]))) return refuse('qn_columns_missing');
    if (!sheet && !g11Text(ch.qnTyped)) return refuse('qn_rows_missing');
    const used = [target].concat(refs); let effs = null;
    if (ch.qnEff === 'typed') {
      const t = g11Text(ch.qnEffTyped); if (!t) return refuse('qn_eff_rows_missing');
      const T = g11Typed(t, [g11bName, s => { const v = g11Number(s); return v === undefined ? undefined : v >= 50 && v <= 200 ? v : { refuse: 'qn_eff_range' }; }]); if (T.ok === false) return T;
      effs = new Map();
      for (const q of T.recs) { if (effs.has(q.v[0])) return refuse('qn_eff_twice', { detail: { value: q.v[0].slice(0, 40) } }); effs.set(q.v[0], q.v[1]); }
      for (const g of used) if (!effs.has(g)) return refuse('qn_eff_missing_gene', { detail: { value: g.slice(0, 40) } });
    }
    const R = g11Read(cols, L, ch, ['qnSample', 'qnGroup', 'qnGene', 'qnCq'], [g11bName, g11bName, g11bName, g11bCq], 'qnTyped'); if (R.ok === false) return R;
    if (!R.recs.length) return refuse('g11_no_rows');
    if (R.recs.length > G11B_WELLS) return refuse('g11_too_many_rows', { detail: { most: G11B_WELLS } });
    const genes = [...new Set(R.recs.map(q => q.v[2]))], groups = [...new Set(R.recs.map(q => q.v[1]))], samples = new Map();
    for (const [what, set] of [['genes', genes], ['groups', groups], ['samples', [...new Set(R.recs.map(q => q.v[0]))]]]) { const c = caseClash(set); if (c) return refuse('names_differ_only_in_case', { detail: { names: c, what } }); }
    for (const g of used) if (!genes.includes(g)) return refuse('qn_gene_not_present', { detail: { value: g.slice(0, 40) } });
    if (!groups.includes(control)) return refuse('qn_control_not_present', { detail: { value: control.slice(0, 40) } });
    if (groups.length > 12) return refuse('qn_too_many_groups', { detail: { most: 12 } });
    const wells = []; let other = 0, nd = 0;
    for (const q of R.recs) {
      const [sample, group, gene, cq] = q.v;
      if (!samples.has(sample)) samples.set(sample, { group, has: new Set() }); else if (samples.get(sample).group !== group) return refuse('qn_sample_two_groups', { detail: { sample: sample.slice(0, 40), a: samples.get(sample).group.slice(0, 40), b: group.slice(0, 40) } });
      if (!used.includes(gene)) { other++; continue; }
      if (cq === 'nd') nd++; else samples.get(sample).has.add(gene);
      wells.push({ sample, group, gene, cq: cq === 'nd' ? null : cq });
    }
    if (samples.size > 500) return refuse('g11_too_many_rows', { detail: { most: 500 } });
    for (const [s, v] of samples) for (const g of used) if (!v.has.has(g)) return refuse('qn_sample_gene_missing', { detail: { sample: s.slice(0, 40), value: g.slice(0, 40) } });
    const per = groups.map(g => ({ name: g, n: [...samples.values()].filter(v => v.group === g).length }));
    const input = { wells, target, references: refs, control };
    if (effs) input.efficiencies = Object.fromEntries(used.map(g => [g, 1 + effs.get(g) / 100]));
    const unit = { level: 'one', column: null, n: samples.size, rows: wells.length, design: { kind: 'norm', target, references: refs, control, eff: ch.qnEff, effPercent: effs ? Object.fromEntries(used.map(g => [g, effs.get(g)])) : null, groups: per, wells: wells.length, nd, other, typed: !sheet } };
    return g11Out(R.X, 'qpcr_normalise', input, {}, unit);
  }
  /* ---- end of job stats-g11-s2 ---- */
  /* ---- job stats-g11-s3 (13 Dec 2026): rows 11.1 and 10.13 of docs/STATS-LIST.md (families/platecurve.js; decisions: docs/jobs/g11-s3/DECISIONS.md) ----
     Plate normalisation, a standard curve, and the area, smoothing and slope of one curve. Every choice is the user's, chosen or typed on the "You chose" page, never read from the data or defaulted;
     rows come from named columns or from text typed in a box (both at once refuse); a row with a missing value leaves out and is counted:
       plate_normalise               pnValue, pnRole (the words pnCtrlLabel = 100%, pnBlankLabel = 0% or pnNoBlank yes, pnSampleLabel), optional pnPlate and pnGroup; pnSummary (mean or median); or pnTyped (lines: plate, role, value)
       standard_curve_interpolation  scX, scY (a row with no x is an unknown, named by scName if chosen), scModel (LL4 or LL5), scLloq, scUloq (optional); or scTyped (x, y) and scTypedUnknown (name, reading)
       curve_area                    cvX, cvY (a repeated x is a replicate), optional cvSem; caBase (the baseline), caMinHeight (optional); or cvTyped (x, y)
       curve_smooth                  cvX, cvY, csNeighbours (whole number); curve_derivative: cvX, cvY, cdOrder (1 or 2) */
  const G11C = ['plate_normalise', 'standard_curve_interpolation', 'curve_area', 'curve_smooth', 'curve_derivative'];
  const G11C_SHEET = { plate_normalise: ['pnValue', 'pnRole', 'pnPlate', 'pnGroup'], standard_curve_interpolation: ['scX', 'scY', 'scName'], curve_area: ['cvX', 'cvY', 'cvSem'], curve_smooth: ['cvX', 'cvY'], curve_derivative: ['cvX', 'cvY'] };
  const G11C_TYPED = { plate_normalise: ['pnTyped'], standard_curve_interpolation: ['scTyped', 'scTypedUnknown'], curve_area: ['cvTyped'], curve_smooth: ['cvTyped'], curve_derivative: ['cvTyped'] };
  const G11C_BOXES = ['pnTyped', 'scTyped', 'scTypedUnknown', 'cvTyped'], G11C_WELLS = 20000, G11C_PLATES = 50, G11C_POINTS = 2000, G11C_GROUPS = 12;
  const g11cNeedsSheet = ch => (G11C_SHEET[ch.id] || []).some(k => g11Given(ch[k]));
  const g11cMean = a => a.reduce((s, v) => s + v, 0) / a.length;
  function g11cFamily(cols, L, ch, o) {
    const sheet = g11cNeedsSheet(ch), typed = G11C_TYPED[ch.id].some(k => g11Text(ch[k]));
    if (sheet && typed) return refuse('g11_both');
    if (G11C_BOXES.some(k => g11Text(ch[k]).length > G11_TYPED_CHARS)) return refuse('g11_typed_too_long', { detail: { most: G11_TYPED_CHARS } });
    if (sheet && !cols) return refuse('bad_input', { detail: 'cols' });
    for (const k of G11C_TYPED[ch.id]) { const c = g11bComma(g11Text(ch[k])); if (c) return c; }
    return ch.id === 'plate_normalise' ? g11cNorm(cols, L, ch, o, sheet) : ch.id === 'standard_curve_interpolation' ? g11cStd(cols, L, ch, o, sheet) : g11cCurve(cols, L, ch, o, sheet);
  }
  /* the sheet columns by name: each in the datasheet and each its own */
  function g11cCols(cols, L, names, ch) {
    const js = names.map(k => atCol(cols, ch[k])), gone = g9Gone(cols, names.map(k => ch[k]), js); if (gone) return gone;
    if (new Set(js).size !== js.length) return refuse('g9_roles_repeat');
    return { ok: true, js, X: sheetOf(g9Clean(cols, new Set(js)), L, { id: -1, holder: -1, group: -1, measure: -1 }) };
  }
  /* ---- plate_normalise ---- */
  function g11cNorm(cols, L, ch, o, sheet) {
    if (ch.pnSummary !== 'mean' && ch.pnSummary !== 'median') return refuse('pn_summary_missing');
    let recs = [], X = null, noBlank = false, groupCol = false, valueJ = -1;
    const word = { control: null, blank: null, sample: null };
    if (sheet) {
      if (!g11Given(ch.pnValue)) return refuse('pn_value_column_missing');
      if (!g11Given(ch.pnRole)) return refuse('pn_role_column_missing');
      if (!g11Given(ch.pnCtrlLabel)) return refuse('pn_control_label_missing');
      if (!g11Given(ch.pnSampleLabel)) return refuse('pn_sample_label_missing');
      noBlank = !g11Given(ch.pnBlankLabel); if (noBlank && ch.pnNoBlank !== 'yes') return refuse('pn_blank_missing');
      word.control = norm(ch.pnCtrlLabel); word.sample = norm(ch.pnSampleLabel); word.blank = noBlank ? null : norm(ch.pnBlankLabel);
      const ws = [word.control, word.sample].concat(noBlank ? [] : [word.blank]); if (new Set(ws).size !== ws.length) return refuse('pn_role_label_twice', { detail: { value: ws.find((w, i) => ws.indexOf(w) !== i).slice(0, 40) } });
      groupCol = g11Given(ch.pnGroup);
      const names = ['pnValue', 'pnRole'].concat(g11Given(ch.pnPlate) ? ['pnPlate'] : [], groupCol ? ['pnGroup'] : []);
      const parse = [g11Number, g11bName].concat(names.slice(2).map(() => g11bName)), Rd = g11cCols(cols, L, names, ch); if (Rd.ok === false) return Rd;
      const rr = g11cRows(Rd.X, Rd.js, parse); if (rr.ok === false) return rr;
      X = Rd.X; valueJ = Rd.js[0];
      for (const q of rr.recs) {
        const role = q.v[1] === word.control ? 'control' : q.v[1] === word.blank ? 'blank' : q.v[1] === word.sample ? 'sample' : null;
        if (!role) return X.bad('pn_role_unknown', Rd.js[1], q.r, q.v[1]);
        const plate = g11Given(ch.pnPlate) ? q.v[2] : undefined, group = groupCol ? q.v[names.length - 1] : role;
        recs.push({ plate, role, value: q.v[0], group });
      }
    } else {
      if (!g11Text(ch.pnTyped)) return refuse('pn_rows_missing');
      const T = g11Typed(g11Text(ch.pnTyped), [g11bName, s => { const t = s.toLowerCase(); return t === 'control' || t === 'blank' || t === 'sample' ? t : undefined; }, g11Number]); if (T.ok === false) return T;
      for (const q of T.recs) recs.push({ plate: q.v[0], role: q.v[1], value: q.v[2], group: q.v[1] });
    }
    if (!recs.length) return refuse('g11_no_rows');
    if (recs.length > G11C_WELLS) return refuse('g11_too_many_rows', { detail: { most: G11C_WELLS } });
    const plates = [...new Set(recs.map(w => (w.plate === undefined ? '1' : w.plate)))], groups = [...new Set(recs.map(w => w.group))];
    const cc = caseClash(plates); if (cc) return refuse('names_differ_only_in_case', { detail: { names: cc, what: 'plates' } });
    if (plates.length > G11C_PLATES) return refuse('g11_too_many_rows', { detail: { most: G11C_PLATES } });
    if (groups.length > G11C_GROUPS) return refuse('pn_too_many_groups', { detail: { most: G11C_GROUPS } });
    for (const p of plates) if (!recs.some(w => (w.plate === undefined ? '1' : w.plate) === p && w.role === 'control')) return refuse('pn_control_missing', { detail: { plate: String(p).slice(0, 40) } });
    const kinds = ['control', 'blank', 'sample'].map(k => recs.filter(w => w.role === k).length);
    const wells = recs.map(w => (w.plate === undefined ? { value: w.value, role: w.role } : { plate: w.plate, value: w.value, role: w.role }));
    const unit = { level: 'one', column: null, n: wells.length, rows: wells.length, design: { kind: 'pnorm', typed: !sheet, valueName: X ? X.name(valueJ) : '', summary: ch.pnSummary, noBlank, plates, groups, groupCol, nControl: kinds[0], nBlank: kinds[1], nSample: kinds[2],
      wells: recs.map(w => ({ plate: w.plate === undefined ? '1' : w.plate, role: w.role, group: w.group, value: w.value })) } };
    return g11Out(X, 'plate_normalise', { wells }, { summary: ch.pnSummary }, unit);
  }
  /* the rows of the columns: a blank leaves its row out (counted), a value of the wrong form refuses with its row (g11Rows, with the columns already read) */
  function g11cRows(X, js, parse) {
    const recs = [];
    for (let r = 0; r < X.rows; r++) {
      if (js.every(j => blank(X.raw ? X.raw(j, r) : X.cell(j, r)))) continue;
      const mk = js.map(j => X.marked(r, j)).find(Boolean); if (mk) { X.leave(mk.why ? String(mk.why) : 'left_out', r); continue; }
      const bj = js.find(j => blank(X.cell(j, r))); if (bj !== undefined) { X.leave(X.blankWhy(r, bj), r); continue; }
      const v = [];
      for (let i = 0; i < js.length; i++) { const raw = String(X.cell(js[i], r)).trim(), x = parse[i](raw); if (x === undefined) return X.bad('values_not_numbers', js[i], r, raw); if (x && x.refuse) return X.bad(x.refuse, js[i], r, raw); v.push(x); }
      recs.push({ r, v });
    }
    return { ok: true, recs };
  }
  /* ---- standard_curve_interpolation ---- */
  function g11cStd(cols, L, ch, o, sheet) {
    if (ch.scModel !== 'LL4' && ch.scModel !== 'LL5') return refuse('sc_model_missing');
    const limit = (k, bad) => { const t = g11Text(ch[k]); if (!t) return undefined; const v = g11Number(norm(t)); return v !== undefined && v > 0 ? v : { bad }; };
    const lloq = limit('scLloq', 'sc_lloq_bad'), uloq = limit('scUloq', 'sc_uloq_bad'); if (lloq && lloq.bad) return refuse(lloq.bad); if (uloq && uloq.bad) return refuse(uloq.bad);
    const xs = [], ys = [], unk = new Map(), order = []; let X = null, tooMany = false, xj = -1, yj = -1;
    const add = (name, v) => { const k = norm(name) === '' ? null : norm(name); if (k === null) { order.push({ name: null, values: [v] }); return; } if (!unk.has(k)) { unk.set(k, { name: String(name).trim(), values: [] }); order.push(unk.get(k)); } if (unk.get(k).values.length >= 200) tooMany = true; else unk.get(k).values.push(v); };
    if (sheet) {
      if (!g11Given(ch.scX)) return refuse('sc_x_missing'); if (!g11Given(ch.scY)) return refuse('sc_y_missing');
      const names = ['scX', 'scY'].concat(g11Given(ch.scName) ? ['scName'] : []), Rd = g11cCols(cols, L, names, ch); if (Rd.ok === false) return Rd;
      X = Rd.X; const [jx, jy, jn = -1] = Rd.js; xj = jx; yj = jy;
      for (let r = 0; r < X.rows; r++) {
        const cx = X.cell(jx, r), cy = X.cell(jy, r), cn = jn >= 0 ? X.cell(jn, r) : '';
        if (blank(cols[jx].cells[r]) && blank(cols[jy].cells[r]) && blank(cn)) continue;
        const mk = Rd.js.map(j => X.marked(r, j)).find(Boolean); if (mk) { X.leave(mk.why ? String(mk.why) : 'left_out', r); continue; }
        if (blank(cy)) { X.leave(X.blankWhy(r, jy), r); continue; }
        const y = g11Number(String(cy).trim()); if (y === undefined) return X.bad('values_not_numbers', jy, r, cy);
        if (blank(cx)) { if (jn >= 0 && !blank(cn)) add(String(cn), y); else X.leave(X.blankWhy(r, jx), r); continue; }
        const x = g11Number(String(cx).trim()); if (x === undefined) return X.bad('values_not_numbers', jx, r, cx);
        if (x < 0) return X.bad('sc_x_negative', jx, r, cx);
        xs.push(x); ys.push(y);
      }
    } else {
      if (!g11Text(ch.scTyped)) return refuse('sc_rows_missing');
      const t = g11Typed(g11Text(ch.scTyped), [g11Number, g11Number]); if (t.ok === false) return t;
      for (const q of t.recs) { if (q.v[0] < 0) return refuse('sc_x_negative', { detail: { value: String(q.v[0]).slice(0, 40), line: q.r + 1 }, rows: [q.r] }); xs.push(q.v[0]); ys.push(q.v[1]); }
      const u = g11Text(ch.scTypedUnknown);
      if (u) {
        const lines = u.split(/\r?\n/).map(l => l.trim()).filter(l => l !== '');
        if (lines.length > G11_TYPED_LINES) return refuse('g11_too_many_rows', { detail: { most: G11_TYPED_LINES } });
        for (const [i, l] of lines.entries()) {
          const t2 = l.split(/[\t,;]/).map(q => q.trim()).filter(q => q !== ''), v = g11Number(t2[t2.length - 1] || '');
          if (t2.length < 1 || t2.length > 2 || v === undefined) return refuse('g11_typed_row', { detail: { line: i + 1, items: 2 } });
          add(t2.length === 2 ? t2[0] : '', v);
        }
      }
    }
    if (tooMany) return refuse('g11_too_many_rows', { detail: { most: 200 } });
    if (!xs.length) return refuse('g11_no_rows');
    if (xs.length > G11C_POINTS) return refuse('g11_too_many_rows', { detail: { most: G11C_POINTS } });
    if (!order.length) return refuse('sc_unknowns_missing');
    if (order.length > 500) return refuse('g11_too_many_rows', { detail: { most: 500 } });
    const used = new Set(order.filter(q => q.name !== null).map(q => norm(q.name).toLowerCase())); let nk = 1;
    for (const q of order) if (q.name === null) { while (used.has('sample ' + nk)) nk++; q.name = 'Sample ' + nk; used.add('sample ' + nk); }
    const clash = caseClash(order.map(q => q.name)); if (clash) return refuse('names_differ_only_in_case', { detail: { names: clash } });
    const unknowns = order.map(q => ({ name: q.name, values: q.values.slice() })), wells = unknowns.reduce((s, q) => s + q.values.length, 0);
    const options = { model: ch.scModel, level: g11Level(o) }; if (lloq !== undefined) options.lloq = lloq; if (uloq !== undefined) options.uloq = uloq;
    const unit = { level: 'one', column: null, n: xs.length, rows: xs.length + wells, design: { kind: 'std', typed: !sheet, xName: X ? X.name(xj) : '', yName: X ? X.name(yj) : '', model: ch.scModel, standards: xs.map((x, i) => ({ x, y: ys[i] })), unknowns: unknowns.map(q => ({ name: q.name, m: q.values.length })), lloqGiven: lloq !== undefined, uloqGiven: uloq !== undefined } };
    return g11Out(X, 'standard_curve_interpolation', { x: xs, y: ys, unknowns }, options, unit);
  }
  /* ---- curve_area, curve_smooth, curve_derivative ---- */
  function g11cCurve(cols, L, ch, o, sheet) {
    const id = ch.id, area = id === 'curve_area';
    let baseline = 0, minHeight = 0, neighbours = 0, order = 0;
    if (area) {
      const b = g11Text(ch.caBase), v = b ? g11Number(norm(b)) : undefined; if (!b) return refuse('ca_baseline_missing'); if (v === undefined) return refuse('ca_baseline_bad'); baseline = v;
      const m = g11Text(ch.caMinHeight); if (m) { const h = g11Number(norm(m)); if (h === undefined || h < 0) return refuse('ca_minheight_bad'); minHeight = h; }
    } else if (id === 'curve_smooth') {
      const t = norm(g11Text(ch.csNeighbours)); if (!t) return refuse('cs_neighbours_missing'); if (!/^\d{1,5}$/.test(t) || Number(t) < 1 || Number(t) > 10000) return refuse('cs_neighbours_bad'); neighbours = Number(t);
    } else { if (ch.cdOrder !== '1' && ch.cdOrder !== '2') return refuse('cd_order_missing'); order = Number(ch.cdOrder); }
    const pts = []; let X = null, sem = false, xj = -1, yj = -1;
    if (sheet) {
      if (!g11Given(ch.cvX)) return refuse('cv_x_missing'); if (!g11Given(ch.cvY)) return refuse('cv_y_missing');
      sem = area && g11Given(ch.cvSem);
      const names = ['cvX', 'cvY'].concat(sem ? ['cvSem'] : []), Rd = g11cCols(cols, L, names, ch); if (Rd.ok === false) return Rd;
      const rr = g11cRows(Rd.X, Rd.js, [g11Number, g11Number].concat(sem ? [s => { const v = g11Number(s); return v !== undefined && v < 0 ? { refuse: 'cv_sem_negative' } : v; }] : [])); if (rr.ok === false) return rr;
      X = Rd.X; xj = Rd.js[0]; yj = Rd.js[1]; for (const q of rr.recs) pts.push({ x: q.v[0], y: q.v[1], sem: sem ? q.v[2] : null });
    } else {
      if (!g11Text(ch.cvTyped)) return refuse('cv_rows_missing');
      const T = g11Typed(g11Text(ch.cvTyped), [g11Number, g11Number]); if (T.ok === false) return T;
      for (const q of T.recs) pts.push({ x: q.v[0], y: q.v[1], sem: null });
    }
    if (!pts.length) return refuse('g11_no_rows');
    if (pts.length > G11C_POINTS) return refuse('g11_too_many_rows', { detail: { most: G11C_POINTS } });
    const by = new Map(); for (const p of pts) { if (!by.has(p.x)) by.set(p.x, []); by.get(p.x).push(p); }
    const xs = [...by.keys()].sort((a, b) => a - b), reps = pts.length > xs.length;
    if (reps && !area) return refuse('cv_x_repeated', { detail: { value: String(xs.find(x => by.get(x).length > 1)) } });
    if (reps && sem) return refuse('cv_sem_with_replicates');
    const sorted = pts.some((p, i) => i > 0 && p.x < pts[i - 1].x), means = xs.map(x => g11cMean(by.get(x).map(p => p.y)));
    let input; if (reps) input = { x: xs, replicates: xs.map(x => by.get(x).map(p => p.y)) }; else if (sem) input = { x: xs, y: xs.map(x => by.get(x)[0].y), sem: xs.map(x => by.get(x)[0].sem) }; else input = { x: xs, y: xs.map(x => by.get(x)[0].y) };
    const options = id === 'curve_area' ? { baseline, minHeight, level: g11Level(o) } : id === 'curve_smooth' ? { neighbours } : { order };
    const unit = { level: 'one', column: null, n: xs.length, rows: pts.length, design: { kind: 'curve', test: id, typed: !sheet, xName: X ? X.name(xj) : '', yName: X ? X.name(yj) : '', reps, sem, sorted, baseline, minHeight, neighbours, order, x: xs, y: means, raw: pts.map(p => ({ x: p.x, y: p.y })) } };
    return g11Out(X, id, input, options, unit);
  }
  /* ---- end of job stats-g11-s3 ---- */

  /* ---- job stats-g10-s4 (13 Dec 2026): rows 10.15, 10.16 and 10.19 of docs/STATS-LIST.md (families/bioassay.js; decisions: docs/jobs/g10-s4/DECISIONS.md) ----
     A benchmark dose, a parallel-line or slope-ratio assay and the synergy of two drugs. Every choice is the user's, chosen or typed on the "You chose" page, never read from the data or defaulted;
     rows come from named columns or from text typed in a box (both at once refuse); a row with a missing value leaves out and is counted:
       benchmark_dose  bdKind (quantal or continuous), bdBmr (the benchmark response, 0.1 or 10%), bdDose with bdN and bdAffected (quantal) or bdResponse (continuous, one value per subject); or bdTyped (dose, n, affected / dose, response)
       parallelline, sloperatio  alPrep, alDose, alResponse, alStandard (the preparation that is the standard); or alTyped (preparation, dose, response)
       drug_synergy    dsA, dsB (the doses of the two drugs, 0 for none), dsResponse, dsResponseIs (inhibition or viability), optional dsNameA, dsNameB; or dsTyped (dose A, dose B, response) */
  const G10D = ['benchmark_dose', 'parallelline', 'sloperatio', 'drug_synergy'];
  const G10D_SHEET = { benchmark_dose: ['bdDose', 'bdN', 'bdAffected', 'bdResponse'], parallelline: ['alPrep', 'alDose', 'alResponse'], sloperatio: ['alPrep', 'alDose', 'alResponse'], drug_synergy: ['dsA', 'dsB', 'dsResponse'] };
  const G10D_TYPED = { benchmark_dose: 'bdTyped', parallelline: 'alTyped', sloperatio: 'alTyped', drug_synergy: 'dsTyped' };
  const g10dNeedsSheet = ch => (G10D_SHEET[ch.id] || []).some(k => g11Given(ch[k]));
  const G10D_ROWS = 3000;
  function g10dFamily(cols, L, ch, o) {
    const sheet = g10dNeedsSheet(ch), typed = g11Text(ch[G10D_TYPED[ch.id]]);
    if (sheet && typed) return refuse('g11_both');
    if (typed.length > G11_TYPED_CHARS) return refuse('g11_typed_too_long', { detail: { most: G11_TYPED_CHARS } });
    if (sheet && !cols) return refuse('bad_input', { detail: 'cols' });
    if (typed) { const c = g11bComma(typed); if (c) return c; }
    return ch.id === 'benchmark_dose' ? g10dBmd(cols, L, ch, o, sheet) : ch.id === 'drug_synergy' ? g10dSyn(cols, L, ch, o, sheet) : g10dAssay(cols, L, ch, o, sheet);
  }
  /* a dose of 0 or more; a count that is a whole number from min */
  const g10dDose = s => { const v = g11Number(s); return v === undefined ? undefined : v < 0 ? { refuse: 'g10d_dose_negative' } : v; };
  const g10dWhole = min => s => { const m = /^(\d{1,9})(?:\.0*)?$/.exec(s); if (m) { const v = Number(m[1]); return v >= min ? v : { refuse: 'g11_out_of_range' }; } return g11Number(s) === undefined ? undefined : { refuse: 'g11_not_whole' }; };
  /* the jobs read their own columns by name; the first name of each is the place of the dose in the row */
  function g10dRead(cols, L, ch, o, sheet, names, parse, needs, rowsCode) {
    if (sheet) for (const [k, code] of needs) if (!g11Given(ch[k])) return refuse(code);
    if (!sheet && !g11Text(ch[G10D_TYPED[ch.id]])) return refuse(rowsCode);
    const R = g11Read(cols, L, ch, sheet ? names : [], parse, G10D_TYPED[ch.id]); if (R.ok === false) return R;
    if (!R.recs.length) return refuse('g11_no_rows');
    if (R.recs.length > G10D_ROWS) return refuse('g11_too_many_rows', { detail: { most: G10D_ROWS } });
    return R;
  }
  /* ---- benchmark_dose ---- */
  function g10dBmd(cols, L, ch, o, sheet) {
    if (ch.bdKind !== 'quantal' && ch.bdKind !== 'continuous') return refuse('bd_kind_missing');
    const quantal = ch.bdKind === 'quantal', t = norm(g11Text(ch.bdBmr)); if (!t) return refuse('bd_bmr_missing');
    const pct = /%$/.test(t), bmr = g11Number(pct ? t.slice(0, -1).trim() : t) / (pct ? 100 : 1);
    if (!(bmr > 0 && bmr < 1)) return refuse('bd_bmr_bad');
    const names = quantal ? ['bdDose', 'bdN', 'bdAffected'] : ['bdDose', 'bdResponse'], need = quantal ? [['bdDose', 'bd_dose_missing'], ['bdN', 'bd_n_missing'], ['bdAffected', 'bd_affected_missing']] : [['bdDose', 'bd_dose_missing'], ['bdResponse', 'bd_response_missing']];
    const R = g10dRead(cols, L, ch, o, sheet, names, quantal ? [g10dDose, g10dWhole(1), g10dWhole(0)] : [g10dDose, g11Number], need, 'bd_rows_missing'); if (R.ok === false) return R;
    const X = R.X;
    if (quantal) for (const q of R.recs) if (q.v[2] > q.v[1]) return X ? X.bad('bd_affected_above_n', cols.findIndex((c, j) => c.name === ch.bdAffected), q.r, String(q.v[2])) : refuse('bd_affected_above_n', { detail: { value: String(q.v[2]).slice(0, 40), line: q.r + 1 }, rows: [q.r] });
    const groups = quantal ? R.recs.map(q => ({ dose: q.v[0], n: q.v[1], affected: q.v[2] })) : null, points = quantal ? null : R.recs.map(q => ({ dose: q.v[0], response: q.v[1] }));
    const unit = { level: 'one', column: null, n: R.recs.length, rows: R.recs.length, design: { kind: 'bmd', typed: !sheet, response: ch.bdKind, bmr, doseName: sheet ? ch.bdDose : '', nName: sheet && quantal ? ch.bdN : '', affName: sheet && quantal ? ch.bdAffected : '', respName: sheet && !quantal ? ch.bdResponse : '', groups, points,
      subjects: quantal ? groups.reduce((s, g) => s + g.n, 0) : points.length } };
    return g11Out(X, 'benchmark_dose', quantal ? { groups } : { dose: points.map(q => q.dose), response: points.map(q => q.response) }, { bmr }, unit);
  }
  /* ---- parallelline, sloperatio ---- */
  function g10dAssay(cols, L, ch, o, sheet) {
    const std = norm(g11Text(ch.alStandard)); if (!std) return refuse('al_standard_missing');
    const R = g10dRead(cols, L, ch, o, sheet, ['alPrep', 'alDose', 'alResponse'], [g11bName, g10dDose, g11Number], [['alPrep', 'al_prep_missing'], ['alDose', 'al_dose_missing'], ['alResponse', 'al_response_missing']], 'al_rows_missing'); if (R.ok === false) return R;
    const preps = [...new Set(R.recs.map(q => q.v[0]))], clash = caseClash(preps); if (clash) return refuse('names_differ_only_in_case', { detail: { names: clash, what: 'preparations' } });
    const X = R.X, pts = R.recs.map(q => ({ prep: q.v[0], dose: q.v[1], response: q.v[2] }));
    const unit = { level: 'one', column: null, n: pts.length, rows: pts.length, design: { kind: 'assay', test: ch.id, typed: !sheet, standard: std, preps, prepName: sheet ? ch.alPrep : '', doseName: sheet ? ch.alDose : '', respName: sheet ? ch.alResponse : '', points: pts } };
    return g11Out(X, ch.id, { prep: pts.map(q => q.prep), dose: pts.map(q => q.dose), response: pts.map(q => q.response) }, { standard: std, level: g11Level(o) }, unit);
  }
  /* ---- drug_synergy ---- */
  function g10dSyn(cols, L, ch, o, sheet) {
    if (ch.dsResponseIs !== 'inhibition' && ch.dsResponseIs !== 'viability') return refuse('ds_response_is_missing');
    const R = g10dRead(cols, L, ch, o, sheet, ['dsA', 'dsB', 'dsResponse'], [g10dDose, g10dDose, g11Number], [['dsA', 'ds_a_missing'], ['dsB', 'ds_b_missing'], ['dsResponse', 'ds_response_missing']], 'ds_rows_missing'); if (R.ok === false) return R;
    const X = R.X, rows = R.recs.map(q => ({ doseA: q.v[0], doseB: q.v[1], response: q.v[2] })), nm = (k, d) => { const t = norm(g11Text(ch[k])); return t && t.length <= 60 ? t : d; };
    const unit = { level: 'one', column: null, n: rows.length, rows: rows.length, design: { kind: 'syn', typed: !sheet, responseIs: ch.dsResponseIs, aName: sheet ? ch.dsA : '', bName: sheet ? ch.dsB : '', respName: sheet ? ch.dsResponse : '', nameA: nm('dsNameA', ''), nameB: nm('dsNameB', ''), rows } };
    return g11Out(X, 'drug_synergy', { rows }, { responseIs: ch.dsResponseIs }, unit);
  }
  /* ---- end of job stats-g10-s4 ---- */
  /* ---- job stats-g8-s1 (10 Dec 2026): a model of an outcome on columns picked on the "You chose" page (rows 8.1, 8.4, 8.13; families/models.js) ----
     The outcome is the column chosen there (modelOutcome; until one is chosen, the column marked as the measurement), the predictor or predictors
     (modelPredictors) and, for the partial correlation, the columns to allow for (modelCovariates): the user's choice, never read from the data.
     One row is one unit: rows that share a holder refuse (model_rows_share_unit), since a model of holder means would be another analysis. A row
     with a value missing in any chosen column (blank, or text that means missing) is left out and counted; a marked row is left out.
       regression           the least-squares line of the outcome on one numeric predictor (engine door regression, engine/results/assoc.mjs)
       partial_correlation  the outcome and one numeric predictor, each with the numeric covariates removed, and the semi-partial correlation
                            (engine door partial_correlation, engine/multiplicity/partial.mjs); the unit of each row (its id or holder) is the subject
       tweedie              the outcome (0 or above, some above 0) on one or more predictors, a column of numbers as a slope and any other as
                            categories, the variance power typed on the page (modelPower, 1 < p < 2), log link (engine door tweedie,
                            engine/glm/tweedie.mjs); the unit of each row is passed as units when a column names it, so the engine checks
                            that each row is its own unit; the interval level is 1 - the plan's alpha */
  const MODEL = ['regression', 'partial_correlation', 'tweedie'];
  const MODEL_MOST = 20, MODEL_LEVELS_MOST = 50;
  function modelFamily(cols, L, ch, o, where) {
    /* an outcome stored by name that is now renamed or empty falls back to the measurement, as the page shows it (families/models.js gather) */
    const filledCol = j => j >= 0 && cols[j].cells.some(v => !blank(v) && !(typeof v === 'string' && MISSING_TEXT.test(v.trim())));
    const yNamed = typeof ch.modelOutcome === 'string' && ch.modelOutcome.trim() ? atCol(cols, ch.modelOutcome) : -1;
    const id = String(ch.id), y = filledCol(yNamed) ? yNamed : where.measure;
    if (y < 0) return refuse('model_outcome_missing');
    const named = j => norm(cols[j].name === undefined || cols[j].name === null ? '' : cols[j].name) !== '';
    const others = cols.map((_, j) => j).filter(j => j !== y && j !== where.id && j !== where.holder && named(j));
    /* no other column to choose: never offered (a sheet of one column keeps its own page, tests/j6-110.test.mjs) */
    if (!others.length) return refuse('model_no_columns');
    const pick = v => (Array.isArray(v) ? v : []).map(n => atCol(cols, n));
    const xs = pick(ch.modelPredictors), zs = id === 'partial_correlation' ? pick(ch.modelCovariates) : [];
    if (!xs.length || xs.some(j => j < 0)) return refuse('model_predictor_missing', { detail: { chosen: xs.filter(j => j >= 0).length } });
    if (id !== 'tweedie' && xs.length > 1) return refuse('model_one_predictor', { detail: { chosen: xs.length } });
    if (id === 'partial_correlation' && (!zs.length || zs.some(j => j < 0))) return refuse('model_covariates_missing', { detail: { chosen: zs.filter(j => j >= 0).length } });
    const all = xs.concat(zs);
    if (new Set(all).size !== all.length || all.includes(y) || (where.id >= 0 && all.includes(where.id)) || (where.holder >= 0 && all.includes(where.holder))) return refuse('model_roles_repeat');
    if (all.length > MODEL_MOST) return refuse('model_too_many', { detail: { chosen: all.length, most: MODEL_MOST } });
    const power = ch.modelPower;
    if (id === 'tweedie' && (typeof power !== 'number' || !Number.isFinite(power))) return refuse('model_power_missing');
    if (id === 'tweedie' && !(power > 1 && power < 2)) return refuse('model_power_bad', { detail: { power } });
    /* text that means missing (NA, -, .) in a chosen column is a blank, so a predictor is never given the level "NA" */
    const keep = new Set([y].concat(all)), clean = cols.map((c, j) => (!keep.has(j) ? c : Object.assign({}, c, { cells: c.cells.map(v => (typeof v === 'string' && MISSING_TEXT.test(v.trim()) ? '' : v)) })));
    /* a predictor of the Tweedie model is a slope when every value in the rows used is a number, else categories (read as text): the rows are
       read first with each predictor as text, so a row left out (marked, or missing a value) never decides it (the "You chose" page reads the
       same rows, families/models.js gather) */
    const spec = ks => ({ design: [], values: [{ key: 'y', col: y, kind: 'number' }].concat(xs.map((j, i) => ({ key: 'x' + i, col: j, kind: ks[i] })), zs.map((j, i) => ({ key: 'z' + i, col: j, kind: 'number' }))) });
    let kinds = xs.map(() => (id === 'tweedie' ? 'text' : 'number'));
    let R = readRows(clean, L, ch, where, spec(kinds));
    if (R.ok === false) return R;
    if (id === 'tweedie') {
      kinds = xs.map((_, i) => (R.recs.every(q => NUMBER.test(q.v['x' + i])) ? 'number' : 'text'));
      if (kinds.includes('number')) { R = readRows(clean, L, ch, where, spec(kinds)); if (R.ok === false) return R; }
    }
    const X = R.X, recs = R.recs, names = xs.map(j => X.name(j)), zNames = zs.map(j => X.name(j));
    if (severalRows(R)) return refuse('model_rows_share_unit', { detail: { column: X.name(R.U.ucol) } });
    /* the unit of each row, said to the engine only when a column names it (the id or holder column); with none, nothing is made up, so the
       engine keeps its caution that each row is assumed to be a separate unit (ruling of 10 Dec 2026, docs/STATS-DECISIONS.md) */
    const units = R.U.ucol >= 0 ? recs.map(q => q.u) : null;
    const level = 1 - (typeof o.alpha === 'number' && o.alpha > 0 && o.alpha < 0.5 ? o.alpha : 0.05);
    const unit = Object.assign(unitFact(R, where, recs.length), { design: { outcome: X.name(y), predictors: names, covariates: zNames, kinds, ...(id === 'tweedie' ? { power } : {}) } });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    const cs = { group: -1, measure: y, id: where.id, unit: R.U.ucol };
    if (id === 'regression') return done(X, X.run(id, [{ name: names[0], values: recs.map(q => q.v.x0) }, { name: X.name(y), values: recs.map(q => q.v.y) }], {}, unit, cs));
    if (id === 'partial_correlation') return done(X, X.run(id, { x: recs.map(q => q.v.x0), y: recs.map(q => q.v.y), z: zs.map((_, i) => recs.map(q => q.v['z' + i])), ...(units ? { subject: units } : {}) }, {}, unit, cs));
    /* the Tweedie model: the outcome 0 or above; each category predictor with 2 to 50 levels */
    const neg = recs.find(q => q.v.y < 0);
    if (neg) return refuse('model_negative', { detail: { column: X.name(y), value: String(neg.v.y) }, rows: [neg.r] });
    for (let i = 0; i < xs.length; i++) if (kinds[i] === 'text') {
      const k = new Set(recs.map(q => q.v['x' + i])).size;
      if (k < 2) return refuse('model_one_level', { detail: { column: names[i] } });
      if (k > MODEL_LEVELS_MOST) return refuse('model_too_many_levels', { detail: { column: names[i], levels: k, most: MODEL_LEVELS_MOST } });
    }
    /* the engine's own keys (y, x1 ...), so a column's name never reaches the model's formula; the names stay with the unit */
    const data = Object.assign({ y: recs.map(q => q.v.y) }, units ? { unit: units } : {});
    xs.forEach((_, i) => { data['x' + (i + 1)] = recs.map(q => q.v['x' + i]); });
    /* the interval level follows the plan's significance level (the engine's t interval on the residual df) */
    const model = Object.assign({ response: 'y', terms: xs.map((_, i) => 'x' + (i + 1)), power, link: 'log', level: Number(level.toFixed(10)) }, units ? { units: 'unit' } : {});
    return done(X, X.run(id, { model, data }, {}, unit, cs));
  }
  /* ---- end of job stats-g8-s1 ---- */
  /* ---- job stats-g9-s2 (14 Dec 2026): rows 9.13, 9.14 and 8.23 of docs/STATS-LIST.md (families/interactions.js; decisions: docs/jobs/g9-s2/DECISIONS.md) ----
     Every column, level and number is the user's, chosen on the "You chose" page, never read from the data or defaulted (a baseline or a reference level is shown and kept, not assumed):
       interaction_interval  ixOutcome, ixOutcomeKind (continuous or binary), ixEvent (the value counted as 1 when binary), ixX, ixXKind (numbers, or two groups with ixXRef the level that is
                             the reference), ixModKind (groups or number), ixMod, ixGroupRef (optional), ixCovariates, ixAt (typed values of a numeric moderator, optional)
       conjoint_amce         cjOutcome (numbers: 0 and 1, or a rating), cjRespondent, cjAttributes (columns), cjBaselines ([[column, level]]), cjRestricted ([[column, column]], at most 3 pairs);
                             the rows are profiles, the respondent is the cluster
       mediation, mediation_parallel, mediation_serial, moderated_mediation, moderated_mediation_second
                             mdX, mdOutcome, mdMediators (1 for mediation; 2 to 10 for parallel; 1 to 10 for the moderated ones), mdFirst and mdSecond (serial, in causal order), mdModerator (moderated
                             ones), mdCovariates, mdAt (typed values of the moderator, optional); the bootstrap is seed 1 and 5000 resamples, always, and said so
     One row is one unit for the interaction and the mediation (rows that share an id or a holder refuse); a row with a missing value leaves out and is counted. */
  const G9B = ['interaction_interval', 'mediation', 'mediation_parallel', 'mediation_serial', 'moderated_mediation', 'moderated_mediation_second'];
  const G9B_SEED = 1, G9B_B = 5000, G9B_PAIRS = 3, G9B_ATTRS = 30;
  function g9bAt(text) {
    const t = g11Text(text); if (!t) return { ok: true, at: undefined };
    const items = t.split(/[\s,;]+/).filter(Boolean), at = [];
    if (items.length > 20) return refuse('g9b_at_form');
    for (const s of items) { const v = g11Number(s); if (v === undefined) return refuse('g9b_at_form', { detail: { value: s.slice(0, 40) } }); at.push(v); }
    return { ok: true, at };
  }
  function g9bCommon(cols, ch, where, roleKeys, extra) {
    const js = roleKeys.map(([k]) => atCol(cols, ch[k])), gone = g9Gone(cols, roleKeys.map(([k]) => ch[k]), js); if (gone) return gone;
    const cs = g9Pick(cols, extra.covariates), cgone = g9Gone(cols, extra.covariates, cs); if (cgone) return cgone;
    const all = js.concat(cs);
    if (new Set(all).size !== all.length || (where.id >= 0 && all.includes(where.id)) || (where.holder >= 0 && all.includes(where.holder))) return refuse('g9_roles_repeat');
    if (all.length > G9_MOST) return refuse('g9_too_many', { detail: { chosen: all.length, most: G9_MOST } });
    return { ok: true, js, cs, all };
  }
  function g9bFamily(cols, L, ch, o, where) { return ch.id === 'interaction_interval' ? g9bInteraction(cols, L, ch, o, where) : g9bMediation(cols, L, ch, o, where); }
  function g9bInteraction(cols, L, ch, o, where) {
    if (!g11Given(ch.ixOutcome)) return refuse('ix_outcome_missing');
    if (ch.ixOutcomeKind !== 'continuous' && ch.ixOutcomeKind !== 'binary') return refuse('ix_outcome_kind_missing');
    if (!g11Given(ch.ixX)) return refuse('ix_x_missing');
    if (ch.ixXKind !== 'numbers' && ch.ixXKind !== 'two') return refuse('ix_x_kind_missing');
    if (ch.ixModKind !== 'groups' && ch.ixModKind !== 'number') return refuse('ix_mod_kind_missing');
    if (!g11Given(ch.ixMod)) return refuse('ix_mod_missing');
    const binary = ch.ixOutcomeKind === 'binary', twoX = ch.ixXKind === 'two', groups = ch.ixModKind === 'groups';
    if (binary && !g11Given(ch.ixEvent)) return refuse('ix_event_missing');
    if (twoX && !g11Given(ch.ixXRef)) return refuse('ix_xref_missing');
    const cov = Array.isArray(ch.ixCovariates) ? ch.ixCovariates : [], C = g9bCommon(cols, ch, where, [['ixOutcome'], ['ixX'], ['ixMod']], { covariates: cov }); if (C.ok === false) return C;
    const [y, x, m] = C.js, cs = C.cs, at = groups ? { ok: true, at: undefined } : g9bAt(ch.ixAt); if (at.ok === false) return at;
    const values = [{ key: 'y', col: y, kind: binary ? 'text' : 'number' }, { key: 'x', col: x, kind: twoX ? 'text' : 'number' }, { key: 'm', col: m, kind: groups ? 'text' : 'number' }].concat(cs.map((j, i) => ({ key: 'c' + i, col: j, kind: 'number' })));
    const R = readRows(g9Clean(cols, new Set(C.all)), L, ch, where, { design: [], values }); if (R.ok === false) return R;
    const X = R.X, recs = R.recs;
    if (severalRows(R)) return refuse('g9_rows_share_unit', { detail: { column: X.name(R.U.ucol) } });
    if (!recs.length) return refuse('g9_no_rows');
    const levels = k => [...new Set(recs.map(q => q.v[k]))].sort(), need = (k, name) => { const c = caseClash(levels(k)); return c ? refuse('names_differ_only_in_case', { detail: { what: name, names: c } }) : null; };
    const design = { outcome: X.name(y), outcomeKind: ch.ixOutcomeKind, x: X.name(x), xKind: ch.ixXKind, modifier: X.name(m), modKind: ch.ixModKind, covariates: cs.map(j => X.name(j)), at: at.at || null, level: g11Level(o) };
    const input = {}, options = { outcome: ch.ixOutcomeKind, level: g11Level(o) };
    if (binary) {
      const lv = levels('y'), cl = need('y', X.name(y)); if (cl) return cl;
      if (lv.length !== 2) return refuse('ix_outcome_levels', { detail: { column: X.name(y), levels: lv.length } });
      const ev = norm(ch.ixEvent); if (!lv.includes(ev)) return refuse('ix_event_not_present', { detail: { value: ev.slice(0, 40) } });
      input.y = recs.map(q => (q.v.y === ev ? 1 : 0)); design.event = ev; design.nonEvent = lv.find(v => v !== ev); design.events = input.y.reduce((s, v) => s + v, 0);
    } else input.y = recs.map(q => q.v.y);
    if (twoX) {
      const lv = levels('x'), cl = need('x', X.name(x)); if (cl) return cl;
      if (lv.length !== 2) return refuse('ix_x_levels', { detail: { column: X.name(x), levels: lv.length } });
      const rf = norm(ch.ixXRef); if (!lv.includes(rf)) return refuse('ix_xref_not_present', { detail: { value: rf.slice(0, 40) } });
      input.x = recs.map(q => q.v.x); options.reference = rf; design.xReference = rf; design.xCompared = lv.find(v => v !== rf);
    } else input.x = recs.map(q => q.v.x);
    if (groups) {
      const lv = levels('m'), cl = need('m', X.name(m)); if (cl) return cl;
      if (lv.length < 2) return refuse('ix_group_levels', { detail: { column: X.name(m), levels: lv.length } });
      if (lv.length > 20) return refuse('g9_too_many', { detail: { chosen: lv.length, most: 20 } });
      input.group = recs.map(q => q.v.m);
      if (g11Given(ch.ixGroupRef)) { const gr = norm(ch.ixGroupRef); if (!lv.includes(gr)) return refuse('ix_groupref_not_present', { detail: { value: gr.slice(0, 40) } }); options.groupReference = gr; }
      design.groups = lv.map(v => ({ name: v, n: input.group.filter(g => g === v).length }));
    } else { input.moderator = recs.map(q => q.v.m); if (at.at) options.at = at.at; }
    if (cs.length) input.covariates = Object.fromEntries(cs.map((_, i) => ['c' + (i + 1), recs.map(q => q.v['c' + i])]));
    const unit = Object.assign(unitFact(R, where, recs.length), { design });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run('interaction_interval', input, options, unit, { group: -1, measure: y, id: where.id, unit: R.U.ucol }));
  }
  function g9bAmce(cols, L, ch, o) {
    if (!g11Given(ch.cjOutcome)) return refuse('cj_outcome_missing');
    if (!g11Given(ch.cjRespondent)) return refuse('cj_respondent_missing');
    const an = Array.isArray(ch.cjAttributes) ? ch.cjAttributes : [];
    if (!an.length) return refuse('amce_attributes_missing');
    if (an.length > G9B_ATTRS) return refuse('g9_too_many', { detail: { chosen: an.length, most: G9B_ATTRS } });
    const jy = atCol(cols, ch.cjOutcome), jr = atCol(cols, ch.cjRespondent), ja = g9Pick(cols, an), gone = g9Gone(cols, [ch.cjOutcome, ch.cjRespondent].concat(an), [jy, jr].concat(ja)); if (gone) return gone;
    const all = [jy, jr].concat(ja); if (new Set(all).size !== all.length) return refuse('g9_roles_repeat');
    const level = s => { const t = norm(s); return t.length > 0 && t.length <= 200 ? t : { refuse: 'g11_out_of_range' }; };
    const R = g11Rows(cols, L, all, [g11Number, level].concat(an.map(() => level))); if (R.ok === false) return R;
    const X = R.X, recs = R.recs; if (!recs.length) return refuse('g9_no_rows');
    const names = an.map((_, i) => 'a' + (i + 1)), attrs = Object.fromEntries(names.map((k, i) => [k, recs.map(q => q.v[2 + i])]));
    for (const [i, k] of names.entries()) { const c = caseClash([...new Set(attrs[k])]); if (c) return refuse('names_differ_only_in_case', { detail: { what: an[i], names: c } }); }
    const nameOfCol = c => { const i = an.findIndex(q => norm(q) === norm(c)); return i < 0 ? null : names[i]; };
    const options = { level: g11Level(o) }, baselines = {}, base = [];
    for (const [c, lv] of Array.isArray(ch.cjBaselines) ? ch.cjBaselines : []) { const k = nameOfCol(c); if (!k) return refuse('cj_baseline_column', { detail: { column: String(c).slice(0, 40) } }); if (!attrs[k].includes(norm(lv))) return refuse('cj_baseline_level', { detail: { column: String(c).slice(0, 40), value: String(lv).slice(0, 40) } }); baselines[k] = norm(lv); base.push([c, norm(lv)]); }
    if (Object.keys(baselines).length) options.baselines = baselines;
    const pairs = Array.isArray(ch.cjRestricted) ? ch.cjRestricted : [], rp = [];
    if (pairs.length > G9B_PAIRS) return refuse('g9_too_many', { detail: { chosen: pairs.length, most: G9B_PAIRS } });
    for (const [a, b] of pairs) { const ka = nameOfCol(a), kb = nameOfCol(b); if (!ka || !kb || ka === kb) return refuse('cj_restricted_pair'); rp.push([ka, kb]); }
    if (rp.length) options.restricted = rp;
    const resp = recs.map(q => q.v[1]), rc = caseClash([...new Set(resp)]); if (rc) return refuse('names_differ_only_in_case', { detail: { what: X.name(jr), names: rc } });
    const G = new Set(resp).size, y = recs.map(q => q.v[0]), binary = y.every(v => v === 0 || v === 1);
    const unit = { level: 'one', column: X.name(jr), n: G, rows: recs.length, design: { outcome: X.name(jy), respondent: X.name(jr), attributes: an.map(j => cols[atCol(cols, j)] ? X.name(atCol(cols, j)) : j), keys: names, baselines: base, restricted: pairs.map(p => p.slice()), binary, level: g11Level(o) } };
    return g11Out(X, 'conjoint_amce', { outcome: y, attributes: attrs, respondent: resp }, options, unit);
  }
  function g9bMediation(cols, L, ch, o, where) {
    const id = ch.id, serial = id === 'mediation_serial', moderated = id === 'moderated_mediation' || id === 'moderated_mediation_second';
    if (!g11Given(ch.mdX)) return refuse('md_x_missing');
    if (!g11Given(ch.mdOutcome)) return refuse('md_outcome_missing');
    const ms = serial ? [ch.mdFirst, ch.mdSecond].filter(g11Given) : (Array.isArray(ch.mdMediators) ? ch.mdMediators : []);
    if (serial ? ms.length !== 2 : id === 'mediation_parallel' ? ms.length < 2 || ms.length > 10 : id === 'mediation' ? ms.length !== 1 : ms.length < 1 || ms.length > 10) return refuse('md_mediators_count', { detail: { id, chosen: ms.length } });
    if (moderated && !g11Given(ch.mdModerator)) return refuse('md_moderator_missing');
    const cov = Array.isArray(ch.mdCovariates) ? ch.mdCovariates : [];
    const roles = [['mdX'], ['mdOutcome']].concat(moderated ? [['mdModerator']] : []), C0 = g9bCommon(cols, ch, where, roles, { covariates: ms.concat(cov) }); if (C0.ok === false) return C0;
    const jx = C0.js[0], jy = C0.js[1], jw = moderated ? C0.js[2] : -1, jm = C0.cs.slice(0, ms.length), jc = C0.cs.slice(ms.length);
    const at = moderated ? g9bAt(ch.mdAt) : { ok: true, at: undefined }; if (at.ok === false) return at;
    const values = [{ key: 'x', col: jx, kind: 'number' }, { key: 'y', col: jy, kind: 'number' }].concat(moderated ? [{ key: 'w', col: jw, kind: 'number' }] : [], jm.map((j, i) => ({ key: 'm' + i, col: j, kind: 'number' })), jc.map((j, i) => ({ key: 'c' + i, col: j, kind: 'number' })));
    const R = readRows(g9Clean(cols, new Set(C0.all)), L, ch, where, { design: [], values }); if (R.ok === false) return R;
    const X = R.X, recs = R.recs;
    if (severalRows(R)) return refuse('g9_rows_share_unit', { detail: { column: X.name(R.U.ucol) } });
    if (!recs.length) return refuse('g9_no_rows');
    const colv = k => recs.map(q => q.v[k]), input = { x: colv('x'), y: colv('y') };
    if (moderated) input.w = colv('w');
    const mlists = jm.map((_, i) => colv('m' + i));
    input.m = id === 'mediation' ? mlists[0] : moderated && ms.length === 1 ? mlists[0] : Object.fromEntries(mlists.map((v, i) => ['m' + (i + 1), v]));
    if (jc.length) input.covariates = Object.fromEntries(jc.map((_, i) => ['c' + (i + 1), colv('c' + i)]));
    const options = { seed: G9B_SEED, B: G9B_B, level: g11Level(o) }; if (at.at) options.at = at.at;
    const design = { x: X.name(jx), outcome: X.name(jy), mediators: jm.map(j => X.name(j)), moderator: moderated ? X.name(jw) : '', covariates: jc.map(j => X.name(j)), at: at.at || null, seed: G9B_SEED, B: G9B_B, level: g11Level(o) };
    const unit = Object.assign(unitFact(R, where, recs.length), { design });
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    return done(X, X.run(id, input, options, unit, { group: -1, measure: jy, id: where.id, unit: R.U.ucol }));
  }
  /* ---- end of job stats-g9-s2 ---- */
  /* ---- job stats-g10-s1 (14 Dec 2026): rows 10.6 and 10.7 of docs/STATS-LIST.md (families/receptor.js; decisions: docs/jobs/g10-s1/DECISIONS.md) ----
     Every column, choice and number is the user's, chosen or typed on the "You chose" page, never read from the data or defaulted:
       binding_saturation    rcX (concentration), rcY (binding), rcModel (specific, or total with a non-specific part)
       binding_competitive   rcX, rcY, rcXKind (the column holds the concentration, or its log10), rcRadio and rcKd (typed, both or neither, for Ki by Cheng and Prusoff)
       binding_association   rcX (time), rcY, rcLigand and rcKoff (typed, both or neither, for kon and Kd)
       binding_dissociation  rcX (time), rcY
       schild                rcAntagonist (concentration), rcUnit (the unit of the antagonist concentration, turned into mol/L), rcFrom (ratio: the dose ratio column rcRatio; ec50: the EC50 column rcEc50 and the typed control EC50 rcControl)
       operational_model     rcX (concentration), rcY, rcCurve (which curve each row belongs to), rcEm (typed system maximum; needed with one curve)
       dose_biphasic, dose_bell  rcX (dose), rcY
     Each row is one reading; replicates are rows that share a concentration. A row with a missing value leaves out and is counted. */
  const G10B = ['binding_saturation', 'binding_competitive', 'binding_association', 'binding_dissociation', 'schild', 'operational_model', 'dose_biphasic', 'dose_bell'];
  const G10B_CURVES = 10, G10B_MOLAR = { M: 1, mM: 1e-3, uM: 1e-6, nM: 1e-9, pM: 1e-12 };   /* pA2 and pKB are of molar concentrations, so the antagonist is turned into mol/L by the unit the user chose */
  function g10bTyped(text, what, positive) {
    const t = g11Text(text).trim(); if (!t) return { ok: true, v: undefined };
    const v = g11Number(t); return v === undefined || (positive && !(v > 0)) ? refuse('rc_typed_number', { detail: { what } }) : { ok: true, v };
  }
  function g10bFamily(cols, L, ch, o) {
    const id = ch.id, level = g11Level(o), schild = id === 'schild', op = id === 'operational_model', comp = id === 'binding_competitive';
    let roles;
    if (schild) {
      if (!g11Given(ch.rcAntagonist)) return refuse('rc_antagonist_missing');
      if (ch.rcFrom !== 'ratio' && ch.rcFrom !== 'ec50') return refuse('rc_sc_from_missing');
      if (!G10B_MOLAR[ch.rcUnit]) return refuse('rc_unit_missing');
      if (!g11Given(ch.rcFrom === 'ratio' ? ch.rcRatio : ch.rcEc50)) return refuse('rc_sc_value_missing');
      roles = ['rcAntagonist', ch.rcFrom === 'ratio' ? 'rcRatio' : 'rcEc50'];
    } else {
      if (!g11Given(ch.rcX)) return refuse('rc_x_missing');
      if (!g11Given(ch.rcY)) return refuse('rc_y_missing');
      if (op && !g11Given(ch.rcCurve)) return refuse('rc_curve_missing');
      if (id === 'binding_saturation' && ch.rcModel !== 'specific' && ch.rcModel !== 'total') return refuse('rc_model_missing');
      if (comp && ch.rcXKind !== 'conc' && ch.rcXKind !== 'log') return refuse('rc_xkind_missing');
      roles = ['rcX', 'rcY'].concat(op ? ['rcCurve'] : []);
    }
    const js = roles.map(k => atCol(cols, ch[k])), gone = g9Gone(cols, roles.map(k => ch[k]), js); if (gone) return gone;
    if (new Set(js).size !== js.length) return refuse('g9_roles_repeat');
    const typed = {}, put = (k, what, positive) => { const t = g10bTyped(ch[k], what, positive); if (t.ok === false) return t; typed[k] = t.v; return null; };
    let bad = null;
    if (comp) bad = put('rcRadio', 'radioligand', true) || put('rcKd', 'Kd', true);
    else if (id === 'binding_association') bad = put('rcLigand', 'ligand', true) || put('rcKoff', 'koff', true);
    else if (schild && ch.rcFrom === 'ec50') { bad = put('rcControl', 'control', true); if (!bad && typed.rcControl === undefined) return refuse('rc_control_missing'); }
    else if (op) bad = put('rcEm', 'Em', false);
    if (bad) return bad;
    if (comp && (typed.rcRadio === undefined) !== (typed.rcKd === undefined)) return refuse('rc_pair_needed', { detail: { what: 'radioligand and Kd' } });
    if (id === 'binding_association' && (typed.rcLigand === undefined) !== (typed.rcKoff === undefined)) return refuse('rc_pair_needed', { detail: { what: 'ligand and koff' } });
    const name = s => { const t = norm(s); return t === '' ? undefined : t.length <= 200 ? t : { refuse: 'g11_out_of_range' }; };
    const logX = comp && ch.rcXKind === 'log', posX = (comp && !logX) || schild;
    const num = pos => s => { const v = g11Number(s); return v === undefined ? undefined : pos && !(v > 0) ? { refuse: 'rc_not_positive' } : v; };
    const parse = schild ? [num(true), num(ch.rcFrom === 'ec50')] : [num(posX), num(false)].concat(op ? [name] : []);
    const R = g11Rows(cols, L, js, parse); if (R.ok === false) return R;
    const X = R.X, recs = R.recs; if (!recs.length) return refuse('g9_no_rows');
    if (recs.length > 5000) return refuse('g11_too_many_rows', { detail: { most: 5000 } });
    const left = [...X.leftBy.values()].reduce((t, a) => t + a.length, 0), nm = j => X.name(j), design = { kind: id, level, rows: recs.length };
    if (schild) {
      design.x = nm(js[0]); design.y = nm(js[1]); design.from = ch.rcFrom; design.concUnit = ch.rcUnit; if (ch.rcFrom === 'ec50') design.control = typed.rcControl;
      const mol = recs.map(q => Number((q.v[0] * G10B_MOLAR[ch.rcUnit]).toPrecision(15))), input = ch.rcFrom === 'ratio' ? { antagonist: mol, doseRatio: recs.map(q => q.v[1]) } : { antagonist: mol, ec50: recs.map(q => q.v[1]), control: typed.rcControl };
      return g11Out(X, id, input, { level }, withMissing({ level: 'one', column: null, n: recs.length, rows: recs.length, design }, left));
    }
    design.x = nm(js[0]); design.y = nm(js[1]); let input; const options = { level };
    if (op) {
      const lv = [...new Set(recs.map(q => q.v[2]))], clash = caseClash(lv); if (clash) return refuse('names_differ_only_in_case', { detail: { what: nm(js[2]), names: clash } });
      if (lv.length > G10B_CURVES) return refuse('g9_too_many', { detail: { chosen: lv.length, most: G10B_CURVES } });
      input = { curves: lv.map(c => ({ name: c, x: recs.filter(q => q.v[2] === c).map(q => q.v[0]), y: recs.filter(q => q.v[2] === c).map(q => q.v[1]) })) };
      design.curve = nm(js[2]); design.curves = input.curves.map(c => ({ name: c.name, n: c.x.length }));
      design.points = input.curves.flatMap((c, j) => c.x.map((v, i) => [v, c.y[i], j]));
      if (typed.rcEm !== undefined) { options.em = typed.rcEm; design.em = typed.rcEm; }
    } else {
      input = { x: recs.map(q => (comp && !logX ? Math.log10(q.v[0]) : q.v[0])), y: recs.map(q => q.v[1]) };
      design.points = input.x.map((v, i) => [v, input.y[i]]);
      if (id === 'binding_saturation') { options.model = ch.rcModel; design.model = ch.rcModel; }
      if (comp) { design.xKind = ch.rcXKind; if (typed.rcRadio !== undefined) { input.radioligand = typed.rcRadio; input.kd = typed.rcKd; design.radioligand = typed.rcRadio; design.kd = typed.rcKd; } }
      if (id === 'binding_association' && typed.rcLigand !== undefined) { input.ligand = typed.rcLigand; input.koff = typed.rcKoff; design.ligand = typed.rcLigand; design.koff = typed.rcKoff; }
    }
    return g11Out(X, id, input, options, withMissing({ level: 'one', column: null, n: recs.length, rows: recs.length, design }, left));
  }
  /* ---- end of job stats-g10-s1 ---- */
  /* ---- job stats-g10-s2 (14 Dec 2026): rows 10.4, 10.5, 10.8, 10.9, 10.17, 10.18 and 10.20 of docs/STATS-LIST.md (families/curveforms.js; decisions: docs/jobs/g10-s2/DECISIONS.md) ----
     Every column, choice and text is the user's, chosen or typed on the "You chose" page, never read from the data or defaulted:
       inhibition        cfX (substrate), cfZ (inhibitor), cfY (rate)
       curve-form        cfX, cfY, cfForm (one of the six forms of row 10.8)
       user_equation_fit cfX, cfY, cfEquation (typed, at most 1000 characters), cfStarts (typed "name = number" for every parameter: the user's starting values)
       logisticgrowth, linearplateau, quadraticplateau, von_bertalanffy, doseresponse   cfX (time, age, amount or dose), cfY
     Each row is one reading; a row with a missing value leaves out and is counted. The equation is only ever text: it is read by the engine's own parser (no eval). */
  const G10C = ['inhibition', 'logisticgrowth', 'curve-form', 'user_equation_fit', 'linearplateau', 'quadraticplateau', 'von_bertalanffy', 'doseresponse'];
  const G10C_FORMS = ['EXP2', 'GAUSS', 'LORENTZ', 'BOLTZMANN', 'SEGLINE', 'SINE'], G10C_EQ = 1000, G10C_BAD_NAMES = ['__proto__', 'constructor', 'prototype'];
  function g10cStarts(text) {
    const t = g11Text(text).trim(); if (!t) return refuse('cf_starts_missing');
    const parts = t.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean), out = {};
    if (!parts.length || parts.length > 10) return refuse('cf_start_form');
    for (const part of parts) {
      const m = /^([A-Za-z_][A-Za-z0-9_]{0,39})\s*=\s*(.+)$/.exec(part), v = m ? g11Number(m[2].trim()) : undefined;
      if (!m || v === undefined || G10C_BAD_NAMES.includes(m[1]) || Object.prototype.hasOwnProperty.call(out, m[1])) return refuse('cf_start_form', { detail: { what: part.slice(0, 40) } });
      out[m[1]] = v;
    }
    return { ok: true, starts: out };
  }
  function g10cFamily(cols, L, ch, o) {
    const id = ch.id, level = g11Level(o), inh = id === 'inhibition';
    if (!g11Given(ch.cfX)) return refuse('cf_x_missing');
    if (inh && !g11Given(ch.cfZ)) return refuse('cf_z_missing');
    if (!g11Given(ch.cfY)) return refuse('cf_y_missing');
    if (id === 'curve-form' && !G10C_FORMS.includes(ch.cfForm)) return refuse('cf_form_missing');
    let eq = '', starts;
    if (id === 'user_equation_fit') {
      eq = typeof ch.cfEquation === 'string' ? ch.cfEquation.trim() : '';
      if (!eq) return refuse('cf_equation_missing');
      if (eq.length > G10C_EQ) return refuse('cf_equation_long');
      const st = g10cStarts(ch.cfStarts); if (st.ok === false) return st; starts = st.starts;
    }
    const roles = inh ? ['cfX', 'cfZ', 'cfY'] : ['cfX', 'cfY'], js = roles.map(k => atCol(cols, ch[k])), gone = g9Gone(cols, roles.map(k => ch[k]), js); if (gone) return gone;
    if (new Set(js).size !== js.length) return refuse('g9_roles_repeat');
    const num = s => g11Number(s), R = g11Rows(cols, L, js, js.map(() => num)); if (R.ok === false) return R;
    const X = R.X, recs = R.recs; if (!recs.length) return refuse('g9_no_rows');
    if (recs.length > 5000) return refuse('g11_too_many_rows', { detail: { most: 5000 } });
    const left = [...X.leftBy.values()].reduce((t, a) => t + a.length, 0), nm = j => X.name(j), design = { kind: id, level, rows: recs.length, x: nm(js[0]), y: nm(js[inh ? 2 : 1]) };
    let input; const options = { level };
    if (inh) {
      input = { substrate: recs.map(q => q.v[0]), inhibitor: recs.map(q => q.v[1]), rate: recs.map(q => q.v[2]) };
      design.z = nm(js[1]); design.levels = [...new Set(input.inhibitor)].sort((a, b) => a - b); design.points = recs.map(q => [q.v[0], q.v[2], design.levels.indexOf(q.v[1])]);
    } else {
      const x = recs.map(q => q.v[0]), y = recs.map(q => q.v[1]);
      input = id === 'logisticgrowth' ? { time: x, value: y } : id === 'doseresponse' ? { dose: x, y } : id === 'curve-form' ? { form: ch.cfForm, x, y } : id === 'user_equation_fit' ? { equation: eq, x, y } : { x, y };
      design.points = x.map((v, i) => [v, y[i]]);
      if (id === 'curve-form') design.form = ch.cfForm;
      if (id === 'user_equation_fit') { design.equation = eq; design.starts = starts; options.starts = starts; }
    }
    return g11Out(X, id, input, options, withMissing({ level: 'one', column: null, n: recs.length, rows: recs.length, design }, left));
  }
  /* ---- end of job stats-g10-s2 ---- */
  /* ---- job stats-g10-s3 (14 Dec 2026): rows 10.2, 10.11, 10.24 and 10.25 of docs/STATS-LIST.md (families/curvetests.js; decisions: docs/jobs/g10-s3/DECISIONS.md) ----
     Every column, choice and number is the user's, chosen or typed on the "You chose" page, never read from the data or defaulted:
       ic50-rules, ic50-relative   ctX (concentration), ctY (response), ctForm (LL3, LL4 or LL5)
       ic50-absolute               the same, and ctResp (typed: the response, on the scale of the column, at which the IC50 is read)
       ic50-across-runs            ctX (one IC50 for each run), ctUnit (the unit of those IC50 values: molar)
       curve-parameter-test        ctX, ctY, ctForm, ctParam (one parameter of that curve), ctValue (typed: the stated value)
       curve_residual_tests        ctX, ctY, ctForm
       curve_robust                ctX, ctY, ctForm, ctQ (the outlier threshold Q, 1 or 5 per cent)
       curve_poisson               ctX, ctY (whole-number counts), ctForm, ctW (optional: the exposure of each count, such as the time or volume counted)
     Each row is one reading (one run for ic50-across-runs); a row with a missing value leaves out and is counted. */
  const G10T = ['ic50-rules', 'ic50-relative', 'ic50-absolute', 'ic50-across-runs', 'curve-parameter-test', 'curve_residual_tests', 'curve_robust', 'curve_poisson'];
  const G10T_IC = ['LL3', 'LL4', 'LL5'];
  const G10T_PARAMS = { LL4: ['b', 'c', 'd', 'e'], LL3: ['b', 'd', 'e'], LL5: ['b', 'c', 'd', 'e', 'f'], MM: ['Vm', 'K'], HILL: ['Vmax', 'K', 'n'], EXP: ['a', 'k'], EXP3: ['a', 'k', 'c'], RISE: ['A', 'k'], GOMPERTZ: ['A', 'k', 'm'], LOGISTIC: ['A', 'k', 'm'],
    LINE: ['a', 'b'], LOGX: ['a', 'b'], POWER: ['a', 'b'], GAUSS: ['A', 'm', 's'], LORENTZ: ['A', 'm', 'w'] };
  const G10T_UNITS = ['M', 'mM', 'uM', 'nM', 'pM', 'fM'];
  function g10tFamily(cols, L, ch, o) {
    const id = ch.id, level = g11Level(o), ic = id.startsWith('ic50-') && id !== 'ic50-across-runs', runs = id === 'ic50-across-runs', pois = id === 'curve_poisson';
    if (!g11Given(ch.ctX)) return refuse('ct_x_missing');
    if (!runs && !g11Given(ch.ctY)) return refuse('ct_y_missing');
    if (runs && !G10T_UNITS.includes(ch.ctUnit)) return refuse('ct_unit_missing');
    if (!runs && !(ic ? G10T_IC : Object.keys(G10T_PARAMS)).includes(ch.ctForm)) return refuse('ct_form_missing');
    let resp, value;
    if (id === 'ic50-absolute') { const t = g11Text(ch.ctResp).trim(); if (!t) return refuse('ct_resp_missing'); resp = g11Number(t); if (resp === undefined) return refuse('ct_typed_number', { detail: { what: 'response' } }); }
    if (id === 'curve-parameter-test') {
      if (!(G10T_PARAMS[ch.ctForm] || []).includes(ch.ctParam)) return refuse('ct_param_missing');
      const t = g11Text(ch.ctValue).trim(); if (!t) return refuse('ct_value_missing'); value = g11Number(t); if (value === undefined) return refuse('ct_typed_number', { detail: { what: 'stated value' } });
    }
    if (id === 'curve_robust' && ch.ctQ !== '1' && ch.ctQ !== '5') return refuse('ct_q_missing');
    const roles = runs ? ['ctX'] : pois && g11Given(ch.ctW) ? ['ctX', 'ctY', 'ctW'] : ['ctX', 'ctY'], js = roles.map(k => atCol(cols, ch[k])), gone = g9Gone(cols, roles.map(k => ch[k]), js); if (gone) return gone;
    if (new Set(js).size !== js.length) return refuse('g9_roles_repeat');
    const num = s => g11Number(s), R = g11Rows(cols, L, js, js.map(() => num)); if (R.ok === false) return R;
    const X = R.X, recs = R.recs; if (!recs.length) return refuse('g9_no_rows');
    if (recs.length > 2000) return refuse('g11_too_many_rows', { detail: { most: 2000 } });
    const left = [...X.leftBy.values()].reduce((t, a) => t + a.length, 0), nm = j => X.name(j), design = { kind: id, level, rows: recs.length, x: nm(js[0]) };
    let input; const options = { level };
    if (runs) { input = { values: recs.map(q => q.v[0]) }; options.unit = ch.ctUnit; design.unit = ch.ctUnit; design.points = recs.map((q, i) => [i + 1, q.v[0]]); }
    else {
      const x = recs.map(q => q.v[0]), y = recs.map(q => q.v[1]); design.y = nm(js[1]); design.form = ch.ctForm;
      design.points = x.map((v, i) => [v, y[i]]);
      if (ic) { input = { model: ch.ctForm, x, y }; if (id === 'ic50-absolute') { options.response = resp; design.response = resp; } }
      else if (id === 'curve-parameter-test') { input = { model: ch.ctForm, x, y, parameter: ch.ctParam, value }; design.parameter = ch.ctParam; design.value = value; }
      else { input = { form: ch.ctForm, x, y }; if (id === 'curve_robust') { options.q = ch.ctQ === '1' ? 0.01 : 0.05; design.q = options.q; } if (pois && js.length === 3) { input.exposure = recs.map(q => q.v[2]); design.exposure = nm(js[2]); design.exposures = input.exposure.slice(); } }
    }
    return g11Out(X, id, input, options, withMissing({ level: 'one', column: null, n: recs.length, rows: recs.length, design }, left));
  }
  /* ---- end of job stats-g10-s3 ---- */
  /* ---- job stats-g7-s1, 10 Dec 2026: several values from each unit (rows 7.1, 7.2, 7.5, 7.9, 7.10, 7.12, 7.17; families/perunit.js and
     families/mixedmodels.js). One row per reading: the group column, the measurement, and the unit's columns as the labels name them (the id, the
     holder, or what stands above it, rule 1). The unit comes from the design, never from a choice made after the data:
       cluster-summary, mixed-fallback-ladder: the cluster is the unit of rule 1 (the holder, or the id with several rows each); a holder's label is
         read within its group only where rule 1a says so, so a holder that holds two groups reaches the engine's averaging check (7.17)
       holders, logholders: the holder is the model's random intercept; the units inside it are the rows
       auc, growth, loggrowth, geeslope: the id names each subject, read at the times of the time column (designTime, or the column marked as the
         date); auc takes the holder as the unit when the subjects share holders that are the unit; growth and geeslope model the subject, so when
         the holder is the unit they refuse and say why (g7_unit_is_holder)
     Numbers go to the engine as they are; nothing is averaged here. */
  const G7 = ['cluster-summary', 'mixed-fallback-ladder', 'holders', 'logholders', 'auc', 'growth', 'loggrowth', 'geeslope'];
  const G7_TIME = ['auc', 'growth', 'loggrowth', 'geeslope'], G7_CLUSTER = ['cluster-summary', 'mixed-fallback-ladder'];
  function g7Run(cols, L, ch, o, where) {
    const id = String(ch.id), y = where.measure;
    if (where.group < 0 || where.wide) return refuse('label_missing', { detail: 'given' });
    let jt = -1;
    if (G7_TIME.includes(id)) {
      if (where.id < 0) return refuse('label_missing', { detail: 'id' });
      jt = atCol(cols, ch.designTime); if (jt < 0) jt = where.date;
      if (jt < 0) return refuse('g7_time_missing');
      if ([y, where.id, where.group, where.holder].includes(jt)) return refuse('design_roles_repeat');
    }
    if ((id === 'holders' || id === 'logholders') && where.holder < 0) return refuse('label_missing', { detail: 'holder' });
    const binary = id === 'geeslope' && !!(L.cols[y] && L.cols[y].sort === 'yesno');
    const values = [{ key: 'y', col: y, kind: binary ? 'yn' : 'number' }].concat(jt >= 0 ? [{ key: 't', col: jt, kind: 'number' }] : []);
    const R = readRows(cols, L, ch, where, { design: [{ key: 'g', col: where.group }], values, given: 'g' });
    if (R.ok === false) return R;
    const X = R.X, U = R.U, recs = R.recs, cellOf = (j, q) => norm(X.cell(j, q.r));
    if (!recs.length) return refuse('g7_no_values');
    const sides = plan(o, [...new Set(recs.map(q => q.d.g))]); if (!sides) return refuse('order_not_the_groups');
    if (sides.length < 2) return refuse('g7_one_group', { detail: { groups: sides.length } });
    /* the ladder reports the group difference of the rung it reached; with 3 or more groups its mixed rung has no joint test, so the holder model (7.9) is the one to use */
    if (id === 'mixed-fallback-ladder' && sides.length !== 2) return refuse('g7_ladder_two_groups', { detail: { groups: sides.length } });
    /* the label of a row's unit column: the hand-over's own (rule 1a read within the group) when that column is the unit, else the cell */
    const labelOf = (j, q) => (U.ucol === j ? q.u : cellOf(j, q));
    const design = { measure: X.name(y), group: X.name(where.group) };
    const unitOut = (j, n, extra) => ({ level: U.level, column: j >= 0 ? X.name(j) : null, n, rows: recs.length, design: Object.assign(design, extra || {}) });
    const order = { order: sides.slice() };
    if (X.leftBy.size) X.notes.push({ code: 'left_out_not_passed_to_the_test' });
    if (G7_CLUSTER.includes(id)) {
      const jc = U.ucol;
      if (jc < 0) return refuse('label_missing', { detail: 'holder' });
      const c = recs.map(q => labelOf(jc, q)), units = new Set(c).size;
      if (units === recs.length) return refuse('g7_no_clusters', { detail: { column: X.name(jc) } });
      const input = { model: { response: 'y', terms: ['g'], factors: { g: sides.slice() }, random: [{ group: 'c' }] }, data: { y: recs.map(q => q.v.y), g: recs.map(q => q.d.g), c }, units, rows: recs.length };
      return done(X, X.run(id, input, {}, unitOut(jc, units, { cluster: X.name(jc) }), { group: where.group, measure: y, id: where.id, unit: jc }));
    }
    if (id === 'holders' || id === 'logholders') {
      /* the unit of the design stands above the holder, or is the start (rule 1: level 'bigger'): a random intercept per holder would count the holders
         as independent units (Hurlbert 1984; Lazic 2010), so these models refuse and name the unit (G7-S1 rulings, STATS-DECISIONS.md) */
      if (U.level === 'bigger') return refuse('g7_unit_above_holder', { detail: { column: X.name(U.ucol) } });
      /* several rows of one subject (the id repeats, or the sheet says several readings each) with each subject its own unit: the model has only the
         holder term, so it would count each reading as independent (Hurlbert 1984; Lazic 2010; G7-S1 fix round 1). Refused, the subject named */
      const sid = where.id >= 0 ? recs.map(q => cellOf(where.id, q)) : null, repeats = !!sid && new Set(sid).size < recs.length;
      if (U.level === 'one' && (U.average || repeats)) return refuse('g7_readings_repeat', { detail: { column: where.id >= 0 ? X.name(where.id) : null } });
      const h = recs.map(q => labelOf(where.holder, q)), units = new Set(h).size;
      /* the holder is in the model as its random intercept, so the caution that holders were shared and not modelled does not apply */
      const w = X.warnings.indexOf('holders_shared_not_modelled'); if (w >= 0) X.warnings.splice(w, 1);
      if (id === 'logholders' && recs.some(q => !(q.v.y > 0))) return refuse('not_positive');
      const input = { data: { y: recs.map(q => q.v.y), g: recs.map(q => q.d.g), h }, units, rows: recs.length };
      return done(X, X.run(id, input, Object.assign({ response: 'y', group: 'g', holder: 'h' }, order), unitOut(where.holder, units, Object.assign({ holder: X.name(where.holder) }, repeats ? { subject: X.name(where.id), subjectRepeats: true } : {})),
        { group: where.group, measure: y, id: where.id, unit: where.holder }));
    }
    /* readings over time of each subject: the subject is the id; with the holder the unit (rule 1), the area goes by holder, the models refuse */
    const held = U.level !== 'one' && U.ucol >= 0 && U.ucol !== where.id;
    if (held && id !== 'auc') return refuse('g7_unit_is_holder', { detail: { column: X.name(U.ucol) } });
    const s = recs.map(q => cellOf(where.id, q)), subjects = new Set(s).size;
    if (subjects === recs.length) return refuse('g7_one_reading_each', { detail: { column: X.name(where.id) } });
    const data = { y: recs.map(q => q.v.y), g: recs.map(q => q.d.g), t: recs.map(q => q.v.t), s };
    const extra = { time: X.name(jt), subject: X.name(where.id) };
    if (id === 'auc') {
      const summary = ch.designSummary === 'incremental' ? 'incremental' : 'auc';
      if (held) data.h = recs.map(q => q.u);
      const units = held ? new Set(data.h).size : subjects;
      const options = Object.assign({ response: 'y', time: 't', subject: 's', group: 'g', measure: summary }, held ? { holder: 'h' } : {});
      return done(X, X.run(id, { data, units, rows: recs.length, order: sides.slice() }, options,
        unitOut(held ? U.ucol : where.id, units, Object.assign(extra, { summary, subjects }, held ? { holder: X.name(U.ucol) } : {})),
        { group: where.group, measure: y, id: where.id, unit: held ? U.ucol : where.id }));
    }
    if (id === 'loggrowth' && recs.some(q => !(q.v.y > 0))) return refuse('not_positive');
    if (id === 'geeslope' && !binary && recs.some(q => !(Number.isInteger(q.v.y) && q.v.y >= 0))) return refuse('g7_not_counts');
    const options = id === 'geeslope' ? { outcome: binary ? 'binary' : 'count', response: 'y', group: 'g', time: 't', subject: 's', control: sides[0], levels: sides.slice() }
      : Object.assign({ response: 'y', group: 'g', time: 't', subject: 's' }, order, ch.designSlope === 'no' ? { slope: false } : {});
    const more = id === 'geeslope' ? { outcome: binary ? 'binary' : 'count' } : { slope: ch.designSlope === 'no' ? 'no' : 'yes' };
    return done(X, X.run(id, { data, units: subjects, rows: recs.length }, options, unitOut(where.id, subjects, Object.assign(extra, more)),
      { group: where.group, measure: y, id: where.id, unit: where.id }));
  }
  /* the unit the hand-over sends for a test of this job, for the "You chose" page (families/perunit.js, mixedmodels.js gather): the column, the n
     and the n in each group, counted from the very labels the engine gets, so the page and the result never differ (G7-S1 fix round 1). null when
     the hand-over refuses (the page then says why) */
  function g7Units(arg) {
    const a = arg || {}, ch = a.chosen;
    if (isRec(ch) && G7S2.includes(ch.id)) return g7s2Units(a);
    if (!isRec(ch) || !G7.includes(ch.id)) return null;
    let b; try { b = build(a); } catch (e) { return null; }
    if (!b || !b.ok || !b.input || !b.input.data) return null;
    const d = b.input.data, lab = G7_CLUSTER.includes(ch.id) ? d.c : ch.id === 'holders' || ch.id === 'logholders' ? d.h : d.h || d.s;
    if (!Array.isArray(lab) || !Array.isArray(d.g)) return null;
    const per = new Map();
    lab.forEach((u, i) => { const g = String(d.g[i]); if (!per.has(g)) per.set(g, new Set()); per.get(g).add(String(u)); });
    return { level: b.unit.level, column: b.unit.column, n: b.unit.n, per: [...per].map(([g, s]) => ({ group: g, n: s.size })) };
  }
  /* the same for the tests of job stats-g7-s2: the subject (ladder, MMRM) or the random intercept's unit (GLMM), counted from the labels the engine
     gets, with the ladder's random slopes as the hand-over fixed them; null when the hand-over refuses */
  function g7s2Units(a) {
    let b; try { b = build(a); } catch (e) { return null; }
    if (!b || !b.ok || !b.input || !b.input.data) return null;
    const d = b.input.data, lab = a.chosen.id === 'glmm' ? d.groups && d.groups.u : d.s, g = Array.isArray(b.input.labels) ? b.input.labels : d.g;
    if (!Array.isArray(lab) || !Array.isArray(g)) return null;
    const per = new Map();
    lab.forEach((u, i) => { const k = String(g[i]); if (!per.has(k)) per.set(k, new Set()); per.get(k).add(String(u)); });
    const order = Array.isArray(b.input.order) ? b.input.order : [...per.keys()];
    return { level: b.unit.level, column: b.unit.column, n: b.unit.n, per: order.map(k => ({ group: k, n: per.has(k) ? per.get(k).size : 0 })),
      slopes: b.unit.design && Array.isArray(b.unit.design.slopes) ? b.unit.design.slopes.slice() : null };
  }
  /* ---- end of job stats-g7-s1 ---- */
  function family(cols, L, ch, o, where, eng) {
    if (ch.id === 'tukey_nonadditivity') return tukeyFamily(cols, L, ch, o, where, eng);
    if (ch.id === 'audps') return audpsFamily(cols, L, ch, o, where);
    if (ch.id === 'dispersion_effects') return dispersionFamily(cols, L, ch, o, where);
    if (ch.id === 'conjoint') return conjointFamily(cols, L, ch, o, where);
    if (MODEL.includes(ch.id)) return modelFamily(cols, L, ch, o, where);   /* job stats-g8-s1 */
    if (NESTED.includes(ch.id)) return nestedFamily(cols, L, ch, o, where);
    if (own(DESIGNS, ch.id)) return designFamily(cols, L, ch, o, where);
    if (DOE.includes(ch.id)) return doeFamily(cols, L, ch, o, where);
    if (ch.id === 'mixture_fit' || ch.id === 'mixture_process_fit') return mixFamily(cols, L, ch, o, where);
    if (own(TRIALS, ch.id)) return trialFamily(cols, L, ch, o, where);
    if (ch.summary === 'share' && SHARE_GEE.includes(ch.id)) return shareGee(cols, L, ch, o, where);
    if (ch.id === 'catslope') return catSlope(cols, L, ch, o, where);
    if (ch.slope || ch.reps) return refuse('unit_summary_not_in_engine', { detail: { summary: 'rate' } });   // a rate per unit is a statistic: not worked out here
    if (ch.id === 'crossovertime') return turnTimes(cols, L, ch, o, where);
    if (PAIRED.includes(ch.id) || G4_TURN.includes(ch.id)) return pairedFamily(cols, L, ch, o, where, eng);
    if (LATER.B4.includes(ch.id) || ch.id === 'logtwowayvar' || ch.id === 'logancova2') return factorsFamily(cols, L, ch, o, where, eng);
    if (['kaplanmeier', 'stratlogrank', 'vialfrailty', 'coxinteraction', 'icluster', 'cox3'].includes(ch.id)) return survivalFamily(cols, L, ch, o, where);
    if (LATER.B5.includes(ch.id)) return countsFamily(cols, L, ch, o, where, eng);
    if (ch.id === 'fourpl') return curveFamily(cols, L, ch, o, where, eng);
    if (CHECKS.includes(ch.id)) return checksFamily(cols, L, ch, o, where, eng);
    if (LATER.B6.includes(ch.id) || ch.id === 'symmetry') return alignedFamily(cols, L, ch, o, where, eng);   /* symmetry: job stats-g13-s1 */
    if (ch.id === 'poissonrate') return g13Rate(cols, L, ch, o, where);   /* job stats-g13-s1 */
    if (ch.id === 'reri') return g13Reri(cols, L, ch, o, where);
    if (['roc', 'auc_difference', 'decision_curve', 'prediction_performance'].includes(ch.id)) return g13Diag(cols, L, ch, o, where);   /* job stats-g13-s2 */
    if (G12.includes(ch.id)) return g12Surv(cols, L, ch, o, where);   /* job stats-g12-s1 */
    if (G12R.includes(ch.id)) return g12Risk(cols, L, ch, o, where);   /* job stats-g12-s2 */
    if (G9.includes(ch.id)) return g9Family(cols, L, ch, o, where);   /* job stats-g9-s1 */
    if (G9B.includes(ch.id)) return g9bFamily(cols, L, ch, o, where);   /* job stats-g9-s2 */
    if (!own(DOORS, ch.id)) {
      const step = Object.keys(LATER).find(s => LATER[s].includes(ch.id));
      return step ? refuse('not_built_yet', { detail: { step, id: ch.id } }) : refuse('test_not_in_handover', { detail: { id: ch.id } });
    }
    return G5S3_GROUPS.includes(ch.id) ? g5s3Groups(cols, L, ch, o, where, eng) : groupsFamily(cols, L, ch, o, where, eng);   /* job stats-g5-s3 */
  }
  /* How the study was run (labels.sheet.conduct: the title row and the panel's questions on start day, place and who
     measured; panel.js conductOf). The unit is never changed here: what the run cannot allow for is said, as a
     warning where the comparison itself may be unfair and as a note where it belongs in the report.
     - several rooms: every room held one group only: the group cannot be told from the room at all
       (`rooms_confounded_with_groups`; Hurlbert 1984); only some rooms did: `room_holds_one_group`; the room column is
       named in a note; else `rooms_not_allowed_for`; `room_conditions_differed` when the user says they differed.
       None of these when the room is itself the unit (what was given was the room's own condition)
     - each compared column with its own measurer or its own start day: `measurer_confounded_with_comparison`,
       `start_day_confounded_with_comparison`
     - one room, the holders in no planned random design: each group's holders kept together is the group mixed with
       its place (`groups_kept_together_in_place`); not kept together, or not known how placed: a note
     - several start days and no start-day column the run allows for: `start_days_not_allowed_for`
     - several people measured: a note (`several_people_measured`) */
  /* A factor wholly tied to what is compared: every level of it holds one group or one compared column only, so no
     analysis can tell the two apart (Hurlbert 1984, Ecol Monogr 54:187; Murray, Varnell and Blitstein 2004, Am J
     Public Health 94:423). No test and no P value then: the hand-over refuses, and the Result page describes the
     values instead (J6 point 6, 4 Dec 2026: the external blind check, docs/jobs/external-check-2026-12-04/COMPARISON.md;
     before this these were warnings beside a test, set on 28 Nov 2026 when "a refusal would also be defensible").
     A partial tie (some levels hold every group) keeps its test and its warning. -> null or { reason, column } */
  function tieOf(cols, L, where) {
    /* each start batch (a column labelled the start, such as Batch 1, 2) held one group only: the batch and the
       groups cannot be told apart, whatever test is picked (science review of the persona fixes, 9 Dec 2026; read from the sheet, so also
       with no answers about how the study was run) */
    if (where.start >= 0 && where.group >= 0 && !where.wide && L.sheet.startRepeat !== true) {
      const s0 = where.start, g = where.group, seen = new Map(), rows = Math.max(cols[s0].cells.length, cols[g].cells.length);
      for (let r = 0; r < rows; r++) { if (L.sheet.leftAt.has(r) && L.sheet.leftAt.get(r).some(x => x.col === undefined)) continue; const st = norm(cols[s0].cells[r] ?? ''), grp = norm(cols[g].cells[r] ?? ''); if (!st || !grp) continue; if (!seen.has(st)) seen.set(st, new Set()); seen.get(st).add(grp); }
      /* every batch one group only (a group may span several batches): the same sheets the additive model refuses (N14c), so every test refuses alike (science review round 2) */
      if (seen.size > 1 && [...seen.values()].every(x => x.size < 2)) return { reason: 'start_batch_tied_to_groups', column: norm(cols[s0].name) };
    }
    const c = L.sheet.conduct; if (!c) return null;
    const roomIsUnit = L.sheet.reached === 'above' && where.above >= 0;
    if (c.rooms === 'several' && !roomIsUnit && where.above >= 0 && where.group >= 0) {
      const a = where.above, g = where.group, seen = new Map(), rows = Math.max(cols[a].cells.length, cols[g].cells.length);
      for (let r = 0; r < rows; r++) { if (L.sheet.leftAt.has(r) && L.sheet.leftAt.get(r).some(x => x.col === undefined)) continue; const room = norm(cols[a].cells[r] ?? ''), grp = norm(cols[g].cells[r] ?? ''); if (!room || !grp) continue; if (!seen.has(room)) seen.set(room, new Set()); seen.get(room).add(grp); }
      /* each group in one room of its own; a group in two or more rooms has its rooms replicated, which is the milder warning below (science review, J6) */
      const per = new Map(); for (const [room, gs] of seen) for (const g2 of gs) per.set(g2, (per.get(g2) || 0) + 1);
      if (seen.size > 1 && [...seen.values()].every(x => x.size < 2) && [...per.values()].every(n => n === 1)) return { reason: 'rooms_tied_to_groups', column: norm(cols[a].name) };
    }
    if (c.rooms === 'one' && (c.placed === 'none' || c.placed === 'order') && c.together === true) return { reason: 'groups_tied_to_place' };
    if (c.startPerColumn === true) return { reason: 'start_day_tied_to_comparison' };
    if (c.whoPerColumn === true) return { reason: 'measurer_tied_to_comparison' };
    if (c.whoPerGroup === true && c.measurers === 'several' && !where.wide && where.group >= 0) return { reason: 'measurer_tied_to_groups' };
    return null;
  }
  function conduct(run, cols, L, where) {
    { const tie = run && run.ok === true ? tieOf(cols, L, where) : null; if (tie) return refuse(tie.reason, { detail: tie.column ? { column: tie.column } : null }); }
    const c = L.sheet.conduct; if (!c || !run || run.ok !== true) return run;
    const warnings = Array.isArray(run.warnings) ? run.warnings.slice() : [], notes = Array.isArray(run.notes) ? run.notes.slice() : [];
    const warn = code => { if (!warnings.includes(code)) warnings.push(code); }, note = (code, value) => { if (!notes.some(x => x && x.code === code)) notes.push(value === undefined ? { code } : { code, value }); };
    const roomIsUnit = L.sheet.reached === 'above' && where.above >= 0;
    if (c.rooms === 'several' && !roomIsUnit) {
      const a = where.above, g = where.group; let alone = false, every = false;
      if (a >= 0 && g >= 0) {
        const seen = new Map(), rows = Math.max(cols[a].cells.length, cols[g].cells.length);
        for (let r = 0; r < rows; r++) { if (L.sheet.leftAt.has(r) && L.sheet.leftAt.get(r).some(x => x.col === undefined)) continue; const room = norm(cols[a].cells[r] ?? ''), grp = norm(cols[g].cells[r] ?? ''); if (!room || !grp) continue; if (!seen.has(room)) seen.set(room, new Set()); seen.get(room).add(grp); }
        alone = seen.size > 0 && [...seen.values()].some(x => x.size < 2);
        every = seen.size > 1 && [...seen.values()].every(x => x.size < 2);
      }
      if (alone) { warn(every ? 'rooms_confounded_with_groups' : 'room_holds_one_group'); note('room_column', norm(cols[a].name)); } else warn('rooms_not_allowed_for');   /* each group in one room of its own: refused above (tieOf); in two or more: this warning */
      if (c.conditions === 'differ') warn('room_conditions_differed'); else if (c.conditions === 'unknown') note('room_conditions_not_known');
    } else if (c.rooms === 'one') {
      if (c.placed === 'none' || c.placed === 'order') note('holders_not_placed_at_random');   /* kept together as well: refused above (tieOf) */
      else if (c.placed === 'unknown') note('placing_not_known');
    }
    if (c.start === 'several' && !L.cols.some(x => x.role === 'start')) warn('start_days_not_allowed_for');
    if (c.measurers === 'several' && c.whoPerColumn !== true) note('several_people_measured');
    return Object.assign(run, { warnings, notes });
  }
  /* Who measured, where the groups are in rows (job panel-reads-labels-gaps, 28 Nov 2026; panel.js conductOf,
     whoPerGroup: the sheet's "Measured by" column, else the user's answer). true: each person measured one group
     only, so the groups cannot be told from the people who measured them (a nuisance variable that goes wholly with
     the groups: Lazic 2016; Hurlbert 1984, as for the rooms): `measurer_confounded_with_groups`. 'some': some people
     measured one group only (Aoife: A; Ben: B and C), so some of the differences between groups go with the person:
     `measurer_holds_one_group`, the twin of `room_holds_one_group` (science review, 28 Nov 2026). No analysis here
     separates the two, so the unit and the numbers stay as they are and the result says it, in place of the note
     `several_people_measured` (said once). Only where a column of groups is compared. */
  function conductRows(run, L, where) {
    const c = L.sheet.conduct; if (!c || !run || run.ok !== true || (c.whoPerGroup !== true && c.whoPerGroup !== 'some') || c.whoPerColumn === true || c.measurers !== 'several' || where.wide || where.group < 0) return run;
    const warnings = Array.isArray(run.warnings) ? run.warnings.slice() : [], notes = (Array.isArray(run.notes) ? run.notes : []).filter(x => !(x && x.code === 'several_people_measured'));
    const warn = code => { if (!warnings.includes(code)) warnings.push(code); };
    warn('measurer_holds_one_group');   /* each person one group only: refused in conduct (tieOf) */
    return Object.assign(run, { warnings, notes });
  }

  /* A plan with two factors needs a second column that differs on purpose. It is the column the user labelled: in the
     right panel's record (a second column labelled as a group or a difference they had before), or, where that record
     has one only, the one other column whose label row "This column holds" says Group (table.meta.cols[j].info.holds,
     sheet.js), read as a kind. Never by its name (Daniel, 29 Nov 2026; before this, walk-fix-a P3 matched the name
     typed in the questions to a column's name). None, or more than one, and the labels stay as they are, so the
     hand-over says a column to compare is missing. -> labels (a copy when changed) */
  function withSecond(labels, meta) {
    const L = isRec(labels) ? labels : null, mc = isRec(meta) && Array.isArray(meta.cols) ? meta.cols : null;
    if (!L || !Array.isArray(L.cols) || !mc) return labels;
    const role = j => (isRec(L.cols[j]) && ROLES.includes(L.cols[j].role) ? L.cols[j].role : 'none');
    const n = L.cols.length, all = Array.from({ length: n }, (_, j) => j);
    if (all.filter(j => role(j) === 'given' || role(j) === 'kind').length !== 1) return labels;
    const hit = all.filter(j => role(j) === 'none' && isRec(mc[j]) && isRec(mc[j].info) && mc[j].info.holds === 'group');
    if (hit.length !== 1) return labels;
    return Object.assign({}, L, { cols: all.map(j => (j === hit[0] ? Object.assign({}, isRec(L.cols[j]) ? L.cols[j] : {}, { role: 'kind' }) : L.cols[j])) });
  }

  /* ---- answers against the sheet (job no-guessing, 4 Dec 2026): an answer the sheet contradicts is kept and flagged;
     the question flow raises it at the end of the part that asked it, after its follow-ups (engine.js mismatches).
     arg: { cols, labels, facts: { cross: o_cross's answer, together: o_together's answer } }. Long layout only.
     -> [{ code, screen, examples }]; examples are cell text from the file: data, escape before showing. ---- */
  function clash(arg) {
    const a = isRec(arg) ? arg : {}, f = isRec(a.facts) ? a.facts : {}, out = [];
    if (!Array.isArray(a.cols) || a.cols.some(c => !isRec(c) || !Array.isArray(c.cells))) return out;
    const L = readLabels(a.labels, a.cols.length);
    const first = test => L.cols.findIndex(test);
    const id = first(c => c.role === 'id'), holder = first(c => c.role === 'holder'), group = first(c => (c.role === 'given' || c.role === 'kind') && c.compare !== 'allow');
    const rows = Math.max(0, ...a.cols.map(c => c.cells.length));
    const cell = (j, r) => (j >= 0 && !blank(a.cols[j].cells[r]) ? norm(a.cols[j].cells[r]) : null);
    const left = r => (L.sheet.leftAt.get(r) || []).some(x => x.col === undefined || x.col === null);
    const byKey = (kj, vj) => { const m = new Map(); for (let r = 0; r < rows; r++) { if (left(r)) continue; const k = cell(kj, r), v = vj === null ? String(r) : cell(vj, r); if (k === null || v === null) continue; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); } return m; };
    if (L.sheet.layout !== 'wide' && id >= 0 && group >= 0) {
      const g = byKey(id, group), two = [...g].filter(([, s]) => s.size > 1).map(([k]) => k);
      if ((f.cross === 'one' || f.cross === 'matched') && two.length) out.push({ code: 'id_in_two_groups', screen: 'o_cross', examples: two.slice(0, 3) });
      /* "each has both" and every ID on one row only: no one was measured again (a column of orders such as AB and BA
         labelled as what was given keeps several rows to an ID, so it is not flagged; review, 4 Dec 2026) */
      const once = [...byKey(id, null)].every(([, s]) => s.size === 1);
      if (f.cross === 'both' && g.size > 1 && !two.length && once) out.push({ code: 'id_one_group', screen: 'o_cross', examples: [] });
    }
    if (f.together === 'alone') {
      const oneRowEach = id >= 0 || !(L.sheet.readings === 'several' || Number(L.sheet.times) > 1);   /* without an ID, rows are the ones measured only when each was read once */
      const many = holder >= 0 && L.sheet.layout !== 'wide' && oneRowEach ? [...byKey(holder, id >= 0 ? id : null)].filter(([, s]) => s.size > 1).map(([k]) => k) : [];
      if (many.length || L.sheet.together === true) out.push({ code: 'holder_shared', screen: 'o_together', examples: many.slice(0, 3) });
    }
    return out;
  }

  /* the wholly tied factor of a sheet before any test, for the Result page (J6 point 6): { cols, labels, options } ->
     null or { reason, column } */
  function tie(arg) {
    const a = arg || {}, cols = a.cols;
    if (!Array.isArray(cols) || cols.some(c => !isRec(c) || !Array.isArray(c.cells))) return null;
    const L = readLabels(a.labels, cols.length), where = locate(cols, L, isRec(a.options) ? a.options : {});
    return where.ok ? tieOf(cols, L, where) : null;
  }
  /* Tests from summary statistics (job stats-g2-s2, 10 Dec 2026; row 2.16; families/summary.js): each group's name, mean, SD and n, typed on the
     "You chose" page and kept on the plan's choice (summaryRows, summaryUnits: the user's yes that each n counts independent units, summaryValue:
     the reference value for one group). Every typed value is checked here, the one rule for the page and the report: summaryCheck gives null or
     { reason, detail } (the words: engine-adapter.js). One group: the one-sample t-test against the value; two: Welch's t-test; three or more:
     Welch's ANOVA (engine/results/summary.mjs). unit.rows is the number of groups typed, unit.n the units they summarise. */
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  function summaryCheck(ch) {
    const rows = ch && Array.isArray(ch.summaryRows) ? ch.summaryRows.filter(r => isRec(r) && !(blank(r.name) && r.mean == null && r.sd == null && r.n == null)) : [];
    if (!rows.length) return { reason: 'no_summary_numbers' };
    const names = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], name = blank(r.name) ? '' : norm(r.name), g = name || String(i + 1);
      if (!name) return { reason: 'summary_name_missing', detail: { row: i + 1 } };
      if (names.includes(name)) return { reason: 'summary_names_repeat', detail: { group: name } };
      names.push(name);
      if (!fin(r.mean)) return { reason: 'summary_mean_missing', detail: { group: g } };
      if (!fin(r.sd)) return { reason: 'summary_sd_missing', detail: { group: g } };
      if (r.sd < 0) return { reason: 'negative_sd', detail: { group: g } };
      if (!Number.isInteger(r.n) || r.n < 1) return { reason: 'n_not_whole_number', detail: { group: g } };
      if (r.n < 2) return { reason: 'summary_n_below_2', detail: { group: g } };
    }
    if (ch.summaryUnits !== true) return { reason: 'n_not_stated_as_independent_units' };
    if (rows.length === 1 && !fin(ch.summaryValue)) return { reason: 'no_fixed_value' };
    return null;
  }
  function summaryRun(ch) {
    const bad = summaryCheck(ch); if (bad) return refuse(bad.reason, bad.detail ? { detail: bad.detail } : {});
    const rows = ch.summaryRows.filter(r => isRec(r) && !(blank(r.name) && r.mean == null && r.sd == null && r.n == null));
    const groups = rows.map(r => ({ name: norm(r.name), mean: r.mean, sd: r.sd, n: r.n }));
    const options = Object.assign({ n: 'independent_units' }, groups.length === 1 ? { value: ch.summaryValue } : {});
    return { ok: true, id: 'fromsummary', input: { groups }, options, unit: { level: 'one', column: null, n: groups.reduce((a, g) => a + g.n, 0), rows: groups.length },
      left: [], missing: groups.map(g => ({ name: g.name, count: 0 })), columns: { group: -1, measure: -1, id: -1, unit: -1 }, notes: [], warnings: [], idName: '' };
  }
  /* a column's cells as numbers (NaN for text and missing tokens), the one reading the three pages share; tested against identify.js and study.js */
  const cellNumbers = cells => { const eu = colUsesEuroDecimal(cells); return cells.map(v => { const x = eu ? euroCell(v) : v; return typeof x === 'string' && MISSING_CELL.test(x) ? NaN : num(x); }); };
  /* the ledger of one outcome without a test (the figure page): the same account, read from the sheet alone */
  function ledger(arg) {
    const a = arg || {}, o = isRec(a.options) ? a.options : {};
    if (!Array.isArray(a.cols) || a.cols.some(c => !isRec(c) || !Array.isArray(c.cells))) return refuse('bad_input', { detail: 'cols' });
    const cols0 = normalizeEuroCols(a.cols), L = readLabels(a.labels, cols0.length), where0 = locate(cols0, L, o);
    if (!where0.ok) return where0;
    /* a measurement cell with text that means missing (NA, ND, <LOD, ...) is read as empty, as build reads it */
    const seen = new Map(), mset = new Set([where0.measure, ...(where0.measures || [])].filter(j => Number.isInteger(j) && j >= 0));
    const cols = cols0.map((c, j) => (!mset.has(j) ? c : Object.assign({}, c, { cells: c.cells.map((v, r) => { if (typeof v === 'string' && MISSING_TEXT.test(v.trim())) { seen.set(r + ',' + j, v.trim()); return ''; } return v; }) })));
    /* the figure may split by another column than the test's group: options.group names it (a column index, -1 for none) */
    const where = Number.isInteger(o.group) ? Object.assign({}, where0, { group: o.group }) : where0;
    promoteMarks(L, activeCols(L, where, typeof a.id === 'string' ? a.id : 'welch'));
    return ledgerOf(cols, L, where, null, typeof a.id === 'string' ? a.id : '', seen);
  }
  const api = Object.freeze({ cellNumbers, build, ledger, find, fromSheet, forSheet, norm, withSecond, clash, tie, summaryCheck, evalueCheck: g9EvalueCheck, mixScale, g5s3Graph, g7Units, g7s2Patterns: Object.freeze(G7S2_PATTERNS.slice()) });
  root.TallyHandover = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
