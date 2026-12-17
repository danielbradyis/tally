/* Tally stats first (Oscail Office; Daniel, 8 Dec 2026, items 2 and 3: "click the button, paste the groups, compare two groups"):
   the bar of tests above the datasheet and the live pane beside it.
   - The bar: one button per family of tests (Descriptives, Compare 2 groups, Compare 3+ groups, Association and fit, Counts and survival,
     All tests), each opening its list; on the right, "Check which test to use", which opens the guided questions (panel.js) on the same data.
   - Picking a test reads the sheet as it is: two or more number columns are the groups side by side (wide); a text column beside a number
     column is the group and the measurement (long). Row 1 holds the column names when the paste detector says so (sheet.js arrive), which is
     accepted at once. The labels it writes are the guided panel's own form (handover.js readLabels), so the result, the figures and the report
     read the sheet the same way.
   - The test is run by the Result page's own path (result.js quick: gather, fit, run), so every number is the engine's; the pane shows the
     Result page's own words, table and figure for it, the one-line note on independent units until the guided questions have been used, and
     buttons to the Result, Figures and Report pages. An edit of the sheet runs the test again.
   Every text from the sheet reaches the page as text only (UI.el). MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const { el } = root.UI, { tr } = root.TALLY_T, I = root.TallyIcons;
  const ic = (n, cls) => el('span', { class: 'i' + (cls ? ' ' + cls : ''), svg: I.svg(n) });
  /* replaceChildren and append write null as the text "null": only real nodes and strings go in (Daniel, 8 Dec 2026, bug a) */
  const kids = (...xs) => xs.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false && x !== '');
  const put = (host, ...xs) => host.replaceChildren(...kids(...xs));
  const doc = root.document;
  const A = () => root.TallyApp, P = () => root.TallyProjects, X = () => root.TallySheet, D = () => root.TallyData, RS = () => root.TallyResult;

  /* the families of the bar, in the order Daniel gave (8 Dec 2026); a test this build has no family for is left out of its list */
  /* the datasheet's own checks (sheet-checks.js, job stats-g1-s4) follow a divider: not tests, so never in the test list or All tests */
  const DESC = [['desc:summary', 'Summary table'], ['desc:dist', 'Shape and normality'], null, ['sheet:rules', 'Impossible-value rules'], ['sheet:checks', 'Data checks'], ['sheet:limits', 'Detection limits'], ['sheet:multi', 'Multiple-response sets']];
  const own = id => /^(desc|sheet):/.test(id || '');   /* drawn by descriptives.js or sheet-checks.js, not run as a test */
  const FAMS = [
    { id: 'desc', icon: 'fdesc', label: 'Descriptives', items: DESC },
    { id: 'two', icon: 'ftwo', label: 'Compare 2 groups', items: ['welch', 'student', 'logwelch', 'mannwhitney', 'brunnermunzel', 'nestedt', null, 'pairedt', 'logpairedt', 'wilcoxon', null, 'yuen', 'kstwo', 'moses', 'wald_wolfowitz'] },
    { id: 'three', icon: 'fthree', label: 'Compare 3+ groups', items: ['welchanova', 'anova', 'logwelchanova', 'kruskal', null, 'rmanova', 'friedman', null, 'twoway', 'ancova', null, 'nestedanova'] },
    { id: 'assoc', icon: 'fassoc', label: 'Association and fit', items: ['regression', 'pearson', 'spearman', 'fourpl', 'blandaltman'] },
    { id: 'checks', icon: 'fdesc', label: 'Check the data', items: ['one_variance', 'distribution_fit', 'bartlett_box', null, 'mardia', 'box_m'] },
    { id: 'count', icon: 'fcount', label: 'Counts and survival', items: ['fisher', 'chisq', 'mcnemar', 'binomial', 'kaplanmeier'] },
  ];
  /* the same question asked of the same units under each condition: each independent test and its paired counterpart (the toggle in the pane) */
  const PAIR = { welch: 'pairedt', student: 'pairedt', logwelch: 'logpairedt', mannwhitney: 'wilcoxon', welchanova: 'rmanova', anova: 'rmanova', kruskal: 'friedman',
    /* two-sample tests (job stats-g2-s1, 10 Dec 2026): Yuen's to the paired t-test, the three rank tests to the signed-rank test, as Welch's and Mann-Whitney's */
    yuen: 'pairedt', kstwo: 'wilcoxon', moses: 'wilcoxon', wald_wolfowitz: 'wilcoxon',
    /* job stats-g2-s2, 10 Dec 2026: the Brunner-Munzel test to the signed-rank test; the nested tests to the paired t-test and repeated-measures ANOVA */
    brunnermunzel: 'wilcoxon', nestedt: 'pairedt', nestedanova: 'rmanova' };
  const UNPAIR = { pairedt: 'welch', logpairedt: 'logwelch', wilcoxon: 'mannwhitney', rmanova: 'welchanova', friedman: 'kruskal' };
  /* the tests with no paired form (job stats-g2-s2 lesson a): the switch to Paired runs the paired test in their place, says so in one line, and the
     switch back to Independent brings back the test picked (s.from), never the paired test's own counterpart */
  const NO_PAIRED = new Set(['yuen', 'kstwo', 'moses', 'wald_wolfowitz', 'brunnermunzel', 'nestedt', 'nestedanova']);
  /* the nested tests read the holder of each row: the pane labels one (holderCol below) */
  const NESTED = new Set(['nestedt', 'nestedanova']);

  /* TALLY_GUIDE_DEFAULT (set only by the page tests of the guided panel, before the page loads): the guided panel open from the start */
  /* per project, in memory: the test shown, how the sheet is read, whether the guided panel is open, whether the pane is folded */
  const SCATTER_TESTS = new Set(['pearson', 'spearman', 'regression']);
  const TIMECOURSE_TESTS = new Set(['rmanova', 'friedman', 'logrmanova']);
  const memo = new Map();
  const st = () => { const p = P() && P().project(); if (!p) return null; if (!memo.has(p.id)) memo.set(p.id, { test: null, from: null, layout: null, paired: null, cols: null, group: -1, measure: -1, splitGroup: -1, showLine: true, showBand: true, timeCourse: false, errorBar: 'ci95', showIndiv: false, guide: root.TALLY_GUIDE_DEFAULT === true, guided: root.TALLY_GUIDE_DEFAULT === true, fold: false, reason: '', busy: false }); return memo.get(p.id); };
  let bar = null, pane = null, timer = 0, turn = 0;

  const kindOf = id => (RS() && RS().kind ? RS().kind(id) : null);
  /* a test's name inside a sentence: "the paired t-test", "repeated-measures ANOVA"; a name that starts with a person's name keeps its capital */
  const lowFirst = n => (/^(Paired|Repeated|One-sample|Mixed)\b/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n);
  const nameOf = id => { if (own(id)) { const d = DESC.find(x => x && x[0] === id); return d ? tr(d[1]) : id; } return (RS() && RS().name(id)) || id; };

  /* ---- reading the sheet ---- */
  /* standard missing-value tokens (shared with handover.js, identify.js and study.js): a numeric column with NA / ND / <LOD stays numeric */
  const MISSING_CELL = /^\s*(na|n\/a|#n\/a|nd|n\.d\.|blq|bloq|nan|null|missing|lod|loq|<\s*lod|<\s*loq|<\s*\d+(?:[.,]\d+)?|\.|-|\u2014|\u2013)\s*$/i;
  function columns(t) {
    return t.cols.map((c, j) => {
      const slice = c.cells.slice(0, t.rows);
      const info = D().columnInfo({ name: c.name, cells: slice });
      if (info.kind === 'mixed' && info.numbers > 0) {
        const nonNum = slice.filter(v => D().cellKind(v) === 'text');
        if (nonNum.length > 0 && nonNum.every(v => MISSING_CELL.test(String(v)))) {
          return { j, name: String(c.name || '').trim(), info: Object.assign({}, info, { kind: 'numbers', text: 0, blank: info.blank + nonNum.length }) };
        }
      }
      return { j, name: String(c.name || '').trim(), info };
    });
  }
  /* a column that can be the group: text with repeated levels, 2 to 20 of them and at most half the filled rows (so A, A, B, B is grouped; code review) (Daniel's live test,
     8 Dec 2026: "Animal", 319 different values, was taken as the group; "Sex" is the group). An ID column, every value its own, never is. */
  const groupLike = c => { const k = c.info.levels.length, filled = c.info.numbers + c.info.text; return c.info.kind === 'text' && k >= 2 && k <= 20 && k <= 0.5 * filled; };
  /* a column to allow for (Daniel's four-persona test, 9 Dec 2026, item 1): titled as a batch or block (Batch, Block, Cohort, Run, Start,
     Start day ...; the guided panel's own titles, panel.js START_TITLE), a value in every filled row, 2 to 10 values that repeat. Never the group
     compared nor the measurement; the additive model allows for it, and a test of groups (Welch, Student, Mann-Whitney ...) ignores it. */
  const START_TITLE = /^(batch|batches|start|start day|start days|start date|start batch|block|blocks|cohort|run|runs)$/i;
  const ID_TITLE = /^(id|row|no|num|#|subject|animal|sample|patient|mouse|mice|larva|larvae|plant|well|unit|code|specimen|replicate|rep|obs|index)(_?id|\s*id|\s*#|\s*no|\s*num)?$/i;
  const OUTCOME_TITLE = /^(outcome|result|status|event|response|survived|survival|alive|dead|pass|success|positive|answer|category|class|grade|score|effect|died|death)$/i;
  const YN_VAL = /^(yes|no|y|n|true|false|t|f|1|0|present|absent|alive|dead|pass|fail|positive|negative|\+|-)$/i;
  const bare = c => c.name.replace(/\s*\([^()]*\)$/, '').trim();
  const startLike = (t, c) => { if (!START_TITLE.test(bare(c))) return false; const v = t.cols[c.j].cells.slice(0, t.rows).filter(x => D().cellKind(x) !== 'blank').map(x => String(x).trim()), k = new Set(v).size, filled = Math.max(...t.cols.map(cc => cc.cells.slice(0, t.rows).filter(x => D().cellKind(x) !== 'blank').length)); return v.length === filled && k >= 2 && k <= 10 && k < v.length; };
  const idLike = (t, c) => {
    if (!c || !ID_TITLE.test(bare(c))) return false;
    const vals = t.cols[c.j].cells.slice(0, t.rows).filter(x => D().cellKind(x) !== 'blank').map(x => String(x).trim());
    if (vals.length < 2 || new Set(vals).size !== vals.length) return false;
    if (c.info.kind === 'numbers' && !vals.every(v => Number.isInteger(Number(v)))) return false;
    return true;
  };
  const isBinaryCol = (t, c) => {
    if (!c || idLike(t, c)) return false;
    const vals = t.cols[c.j].cells.slice(0, t.rows).filter(x => D().cellKind(x) !== 'blank').map(x => String(x).trim().toLowerCase());
    if (vals.length < 2) return false;
    const u = [...new Set(vals)];
    return u.length === 2 && u.every(v => YN_VAL.test(v));
  };
  const isCatCol = (t, c) => {
    if (!c || idLike(t, c)) return false;
    const vals = t.cols[c.j].cells.slice(0, t.rows).filter(x => D().cellKind(x) !== 'blank').map(x => String(x).trim());
    if (vals.length < 2) return false;
    const u = [...new Set(vals)];
    if (u.length < 2 || u.length > 8) return false;
    if (c.info.kind === 'text') return true;
    return c.info.kind === 'numbers' && vals.every(v => Number.isInteger(Number(v)));
  };
  const tableMeasures = (t, cs, groupJ) => {
    const score = c => (OUTCOME_TITLE.test(bare(c)) ? 0 : isBinaryCol(t, c) ? 1 : 2);
    const cats = cs.filter(c => c.j !== groupJ && isCatCol(t, c)).sort((a, b) => score(a) - score(b) || b.j - a.j);
    return cats.length ? cats : cs.filter(c => c.j !== groupJ && !idLike(t, c));
  };
  function detect(t) {
    const cs = columns(t), lateOf = new Map(cs.map(c => [c.j, startLike(t, c) ? 1 : 0])), byLate = (a, b) => lateOf.get(a.j) - lateOf.get(b.j) || a.j - b.j;
    const allNums = cs.filter(c => c.info.kind === 'numbers').sort(byLate);
    const nonIdNums = allNums.filter(c => !idLike(t, c));
    const nums = nonIdNums.length ? nonIdNums : allNums;
    const texts = cs.filter(groupLike).sort(byLate);   /* a batch column or ID column is never taken as the group or the measurement while another will do */
    if (texts.length && nums.length) return { layout: 'long', group: texts[0].j, measure: nums[0].j, cols: nums.map(c => c.j).sort((a, b) => a - b) };
    if (texts.length >= 2) {
      const tms = tableMeasures(t, cs, texts[0].j);
      return { layout: 'long', group: texts[0].j, measure: tms.length ? tms[0].j : texts[1].j, cols: nums.map(c => c.j) };
    }
    return { layout: 'wide', group: -1, measure: -1, cols: nums.map(c => c.j) };
  }
  const hasData = t => !!t && columns(t).some(c => c.info.numbers > 0 || c.info.text > 0);
  /* Row 1 typed as the group names (A1 Control, B1 Treated, numbers under them) with no column titles yet: Row 1 becomes the titles, as the paste
     detector's names row does, and the numbers move up one row (Daniel, 8 Dec 2026, bug b). Only when the user picks a test. -> true when it changed the sheet */
  function promote(t) {
    if (!t || !X().titled || !X().titled(t)) return false;
    /* any sheet whose row 1 reads as the titles (sheet.js row1Titles; Daniel's four-persona test, 9 Dec 2026, item 2: Mouse | Diet | Liver TG typed
       in row 1 was counted as a subject), the same rule as the "Use Row 1 as column titles" button above the sheet */
    const filled = X().row1Titles(t); if (!filled) return false;
    if (root.Grid && root.Grid.record) root.Grid.record(tr('Titles from row 1'));   /* one step for Undo (review, 8 Dec 2026) */
    X().useRow1(t, filled);
    if (root.Grid) root.Grid.render(true);
    return true;
  }
  /* the labels in the guided panel's form (handover.js readLabels): wide, every chosen column a measurement, paired or not; long, the group
     column and the measurement column. No column shared a holder (together: false) until the guided questions say otherwise. */
  function writeLabels(t, s) {
    const isScat = SCATTER_TESTS.has(s.test);
    const cs = columns(t), k = kindOf(s.test);
    const L = { sheet: s.layout === 'wide' ? { layout: 'wide', differs: 'given', paired: !!s.paired, together: false } : { layout: 'long', together: false }, cols: t.cols.map(() => ({ role: 'none' })) };
    if (s.layout === 'wide') {
      for (const j of s.cols) { if (L.cols[j]) L.cols[j] = { role: 'measure' }; }
    } else {
      if (L.cols[s.group]) L.cols[s.group] = { role: 'given' };
      if (/twoway/.test(String(s.test)) && Number.isInteger(s.group2) && s.group2 >= 0 && s.group2 !== s.group && s.group2 !== s.measure && L.cols[s.group2] && L.cols[s.group2].role === 'none') L.cols[s.group2] = { role: 'given' };
      if (L.cols[s.measure]) {
        const mc = cs[s.measure];
        const sort = k === 'table' ? (isBinaryCol(t, mc) ? 'yesno' : (mc && mc.info.kind === 'text' ? 'category' : undefined)) : undefined;
        L.cols[s.measure] = sort ? { role: 'measure', sort } : { role: 'measure' };
      }
      const b = cs.filter(c => c.j !== s.group && c.j !== s.measure && startLike(t, c));
      if (b.length === 1) L.cols[b[0].j] = { role: 'start' };   /* one batch column: the column to allow for (two would be a guess) */
      /* a nested test (job stats-g2-s2) OR an explicit container column chosen in the exploratory design check */
      const h = Number.isInteger(s.holder) && s.holder >= 0 && s.holder < t.cols.length ? s.holder : (NESTED.has(s.test) ? holderCol(t, s) : -1);
      if (h >= 0) { L.cols[h] = { role: 'holder' }; L.sheet.together = true; L.sheet.reached = 'holder'; }
    }
    /* a long table with the subject named (identify.js): the subject column is the row label even though its values repeat, and a within factor is the date */
    if (s.layout !== 'wide' && Number.isInteger(s.idCol) && s.idCol >= 0 && L.cols[s.idCol] && s.idCol !== s.group && s.idCol !== s.measure) L.cols[s.idCol] = { role: 'id' };
    if (s.layout !== 'wide' && s.test === 'mixedanova' && Number.isInteger(s.dateCol) && s.dateCol >= 0 && L.cols[s.dateCol] && s.dateCol !== s.group && s.dateCol !== s.measure) L.cols[s.dateCol] = { role: 'date' };
    /* Preserve ID columns so SI Table S1 keeps ID and handover identifies each subject */
    for (const c of cs) {
      if (L.cols[c.j] && L.cols[c.j].role === 'none' && idLike(t, c)) { L.cols[c.j] = { role: 'id' }; break; }
    }
    if (isScat && Array.isArray(s.cols) && s.cols.length >= 2) {
      const xj = s.cols[0], yj = s.cols[1], gj = Number.isInteger(s.splitGroup) && s.splitGroup >= 0 && s.splitGroup < t.cols.length ? s.splitGroup : -1;
      L.sheet.relate = { x: xj, y: yj, group: gj, showLine: s.showLine !== false, showBand: s.showBand !== false };
      if (gj >= 0 && L.cols[gj] && L.cols[gj].role === 'none') L.cols[gj] = { role: 'given' };
      /* Auto-populate modelOutcome / modelPredictors when running linear regression so models.js runs immediately with exact X/Y */
      const p = P() && P().project();
      if (s.test === 'regression' && p && t.cols[xj] && t.cols[yj]) {
        const xn = String(t.cols[xj].name || '').trim(), yn = String(t.cols[yj].name || '').trim();
        if (xn && yn) {
          p.picks = Object.assign({}, p.picks, { regression: { modelOutcome: yn, modelPredictors: [xn] } });
        }
      }
    }
    if ((s.timeCourse || TIMECOURSE_TESTS.has(s.test)) && s.layout === 'wide' && Array.isArray(s.cols) && s.cols.length >= 3) {
      const gj = Number.isInteger(s.splitGroup) && s.splitGroup >= 0 && s.splitGroup < t.cols.length && !s.cols.includes(s.splitGroup) ? s.splitGroup : -1;
      L.sheet.timeCourse = { cols: s.cols.slice(), group: gj, errorBar: s.errorBar || 'ci95', showIndiv: !!s.showIndiv };
      L.sheet.paired = true;
    }
    X().ensure(t).labels = L;
    if ((!root.TallyProjects || !root.TallyProjects.draft || root.TallyProjects.draft.may(P().project().id))) try { root.localStorage.setItem(OWN + P().project().id, JSON.stringify(L)); } catch { /* no storage: lasts this visit */ }
  }
  /* the holder column for a nested test: the only text column, other than the group and an ID, whose values repeat and each sit in one group; -1 when there is
     none or more than one (a guess between two is never made: the guided panel asks) */
  function holderCol(t, s) {
    const cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim();
    const fits = columns(t).filter(c => c.j !== s.group && c.j !== s.measure && c.info.kind === 'text' && !startLike(t, c)).filter(c => {
      const by = new Map(); let n = 0;
      for (let r = 0; r < t.rows; r++) { const h = cell(c.j, r), g = cell(s.group, r); if (!h) continue; n++; if (by.has(h) && by.get(h) !== g) return false; by.set(h, g); }
      return by.size >= 2 && by.size < n;
    });
    return fits.length === 1 ? fits[0].j : -1;
  }
  /* labels on the sheet that the pane did not write (the guided panel's: holders, pairing, dates) are never replaced, also after a restart
     (code review, 8 Dec 2026). OWN keeps a copy of the labels the pane itself last wrote for each project. */
  const OWN = 'tally.quick.v1.labels.';
  function panelLabels(t) {
    const L = t && t.meta && t.meta.labels;
    if (!L || !Array.isArray(L.cols) || !L.cols.some(c => c && c.role && c.role !== 'none')) return false;
    /* Incomplete guided sessions (opened and closed before C11) must not block direct Analyse tests */
    if (!(L.sheet && typeof L.sheet.together === 'boolean')) return false;
    let mine = null; try { mine = root.localStorage.getItem(OWN + P().project().id); } catch { mine = null; }
    return mine !== JSON.stringify(L);
  }
  /* how the sheet is read for a test: what the user set in the pane, else what the sheet looks like; a paired test reads the columns side by side */
  function settle(t, s, id) {
    const cs = columns(t), d = detect(t), k = kindOf(id);
    if (!s.layout || (s.layout === 'wide' && (s.cols === null || s.cols.some(j => j >= t.cols.length))) || (s.layout === 'long' && (typeof s.group !== 'number' || typeof s.measure !== 'number' || s.group >= t.cols.length || s.measure >= t.cols.length))) Object.assign(s, { layout: d.layout, cols: d.cols, group: d.group, measure: d.measure, paired: null });
    else if (s.layout === 'wide') {
      const kept = s.cols.filter(j => d.cols.includes(j));
      if (k === 'groups' && d.layout === 'long' && kept.length < 2) {
        Object.assign(s, { layout: 'long', group: d.group, measure: d.measure, cols: d.cols, paired: false });
      } else {
        s.cols = kept.length >= (SCATTER_TESTS.has(id) ? 2 : 1) ? kept : d.cols;
      }
    } else if (s.cols === null) s.cols = d.cols;
    if (k === 'table') {
      const texts = cs.filter(groupLike);
      if (texts.length) {
        s.layout = 'long';
        if (s.group < 0 || s.group >= t.cols.length || !groupLike(cs[s.group])) s.group = texts[0].j;
        const tms = tableMeasures(t, cs, s.group);
        if (tms.length && (s.measure < 0 || s.measure >= t.cols.length || s.measure === s.group || idLike(t, cs[s.measure]) || !isCatCol(t, cs[s.measure]))) s.measure = tms[0].j;
      }
      s.paired = false;
    } else if (k === 'paired' || k === 'repeated' || k === 'variables') {
      if (s.layout === 'long' && d.cols.length >= 2 && !(Number.isInteger(s.idCol) && s.idCol >= 0)) { s.layout = 'wide'; s.cols = d.cols.slice(); }
      s.paired = true;
      if (SCATTER_TESTS.has(id) && s.cols.length > 2) s.cols = s.cols.slice(0, 2);
      if (SCATTER_TESTS.has(id) && typeof s.splitGroup === 'number' && s.splitGroup >= t.cols.length) s.splitGroup = -1;
    } else if (k === 'groups') s.paired = false;
    else if (s.paired === null) s.paired = false;
  }

  function confirmClearAnalysis() {
    const app = A(), U = root.UI;
    if (!app || !app.dialog || !U) { clearAnalysis(); return; }
    let d = null;
    d = app.dialog(tr('Clear current analysis?'),
      el('p', { text: tr('This removes the current test and result from this view. Your data in the datasheet will not be deleted.') }),
      el('div', { class: 'btns end' },
        U.button(tr('Cancel'), () => d && d.close(), 'btn'),
        U.button(tr('Clear analysis'), () => { if (d) d.close(); clearAnalysis(); }, 'btn primary')));
  }
  function drawSampleNote() {
    const data = doc && doc.getElementById('data'); if (!data) return;
    let box = data.querySelector('.sample-note');
    const p = P() && P().project();
    const ex = p && p.example && (root.TALLY_FIELD_EXAMPLES || []).find(f => f.id === p.example);
    const noteTxt = p && (p.studyNote || (ex ? tr(ex.question) + (ex.source ? ' (' + tr('Source') + ': ' + ex.source + ')' : '') : ''));
    if (!noteTxt || (p && p.studyNoteDismissed)) { if (box) box.remove(); return; }
    if (!box) { box = el('div', { class: 'sample-note', role: 'note' }); data.prepend(box); }
    put(box,
      el('span', { class: 'sn-tag', text: tr('Sample study') }),
      el('span', { class: 'sn-txt', text: noteTxt }),
      el('button', { type: 'button', class: 'sn-x', 'aria-label': tr('Hide study note'), title: tr('Hide study note'), onclick: () => { if (p) p.studyNoteDismissed = true; box.remove(); } }, '\u00d7'));
  }
  function clearAnalysis() {
    const p = P() && P().project(), s = st(); if (!p || !s) return;
    s.test = null; s.from = null; s.reason = ''; s.busy = false; s.fold = false;
    s.layout = null; s.cols = null; s.group = -1; s.group2 = -1; s.idCol = -1; s.dateCol = -1; s.measure = -1; s.paired = null;
    if (root.TallyDescriptives) root.TallyDescriptives.use(p, null);
    if (root.TallySheetChecks) root.TallySheetChecks.use(p, null);
    if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
    draw();
    if (root.Grid && root.Grid.fill) root.Grid.fill();
    if (root.Grid) root.Grid.render(true);
  }
  async function pick(id, cfg) {
    const p = P().project(), t = A().table(), s = st(); if (!p || !t || !s) return;
    const targetView = cfg && typeof cfg === 'object' && cfg.goTo ? cfg.goTo : null;
    if (!targetView && doc && doc.body && !doc.body.classList.contains('ondata') && !doc.body.classList.contains('onresult') && !doc.body.classList.contains('onfigures') && A() && A().show) A().show('data');
    s.test = id; s.from = null; s.reason = ''; s.group2 = -1; s.idCol = -1; s.dateCol = -1;
    if (cfg && typeof cfg === 'object') {
      if (cfg.layout) s.layout = cfg.layout;
      if (Array.isArray(cfg.cols)) s.cols = cfg.cols.slice();
      if (typeof cfg.group === 'number') s.group = cfg.group;
      s.idCol = typeof cfg.id === 'number' ? cfg.id : -1; s.dateCol = typeof cfg.date === 'number' ? cfg.date : -1;   /* long repeated measures: the subject column and, for a mixed ANOVA, the within factor */
      s.group2 = typeof cfg.group2 === 'number' ? cfg.group2 : -1;   /* the second factor of a two-way design (identify.js) */
      if (typeof cfg.measure === 'number') s.measure = cfg.measure;
      if (typeof cfg.paired === 'boolean') s.paired = cfg.paired;
      if (typeof cfg.holder === 'number') s.holder = cfg.holder; else s.holder = -1;
      if (typeof cfg.splitGroup === 'number') s.splitGroup = cfg.splitGroup;
      if (typeof cfg.showLine === 'boolean') s.showLine = cfg.showLine;
      if (typeof cfg.showBand === 'boolean') s.showBand = cfg.showBand;
      s.timeCourse = cfg.timeCourse === true || (TIMECOURSE_TESTS.has(id) && Array.isArray(cfg.cols) && cfg.cols.length >= 3);
      if (cfg.errorBar) s.errorBar = cfg.errorBar;
      if (typeof cfg.showIndiv === 'boolean') s.showIndiv = cfg.showIndiv;
      s.guided = false;
    } else if (SCATTER_TESTS.has(id)) {
      const cs = columns(t), grps = cs.filter(groupLike);
      if (s.splitGroup === undefined || s.splitGroup === null) s.splitGroup = grps.length ? grps[0].j : -1;
      if (s.showLine === undefined) s.showLine = true;
      if (s.showBand === undefined) s.showBand = true;
      s.timeCourse = false;
    } else if (TIMECOURSE_TESTS.has(id)) {
      const cs = columns(t), grps = cs.filter(groupLike);
      s.timeCourse = true;
      if (s.splitGroup === undefined || s.splitGroup === null || s.splitGroup < -1) s.splitGroup = grps.length ? grps[0].j : -1;
    } else {
      s.timeCourse = false;
    }
    /* If the user opened and closed Help me choose without completing it, picking a test directly from Analyse resets quick auto-labelling cleanly */
    if (s.guided && !(t && t.meta && t.meta.labels && t.meta.labels.sheet && typeof t.meta.labels.sheet.together === 'boolean')) s.guided = false;
    if (root.TallyDescriptives) root.TallyDescriptives.use(p, /^desc:/.test(id) ? id : null);   /* the Result, Figures and Report pages follow the choice */
    if (root.TallySheetChecks) root.TallySheetChecks.use(p, /^sheet:/.test(id) ? id : null);
    if (s.guide) setGuide(false);
    if (s.fold) s.fold = false;
    await go(p, t, s, true, !!(cfg && typeof cfg === 'object'));
    if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
    if (targetView && root.TallyShell && root.TallyShell.go) root.TallyShell.go(targetView);
  }
  async function go(p, t, s, picked, keepCfg) {
    const me = ++turn;
    s.busy = false;
    if (!keepCfg && !s.guided && panelLabels(t)) s.guided = true;
    if (X().pending(t)) X().confirm(t);   /* the detector's choice of the names row is accepted; "Check which test to use" can change it */
    if (!hasData(t)) { s.reason = ''; draw(); return; }
    if (!s.guided) { if (picked && promote(t)) { s.cols = null; if (A().changed) A().changed(); } settle(t, s, s.test); writeLabels(t, s); }   /* row 1 as titles only when the user picks a test, never on a later edit */
    if (root.TallyShell && root.TallyShell.flush) root.TallyShell.flush();
    if (own(s.test)) { draw(); return; }
    s.busy = true; draw();
    let r;
    try { r = await RS().quick(p, s.test); } catch (e) { r = { ok: false, reason: tr('Could not run the test: {m}', { m: e && e.message || e }) }; }
    if (me !== turn || P().project() !== p) { if (me === turn) s.busy = false; return; }
    s.busy = false; s.reason = r.ok ? '' : r.reason || tr('Tally could not run this test on these data.');
    if (!r.ok && p && p.result) p.result = null;
    if (r.ok) recordAnalysis(p, t, s);
    P().save(); if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
    draw();
  }

  /* ---- Multi-analysis workflow on the same dataset (Daniel, 13 Dec 2026) ---- */
  function analysisLabel(t, s) {
    const colTitle = j => (t && t.cols[j] ? String(t.cols[j].name || '').replace(/\s*\([^)]*\)$/, '').trim() : '');
    if (SCATTER_TESTS.has(s.test) && Array.isArray(s.cols) && s.cols.length >= 2) {
      const x = colTitle(s.cols[0]), y = colTitle(s.cols[1]);
      const g = Number.isInteger(s.splitGroup) && s.splitGroup >= 0 ? colTitle(s.splitGroup) : '';
      return g ? `${y} vs ${x} (${g})` : `${y} vs ${x}`;
    }
    if (s.layout === 'long' && s.measure >= 0 && s.group >= 0) {
      return `${colTitle(s.measure)} by ${colTitle(s.group)} (${nameOf(s.test)})`;
    }
    if (s.layout === 'wide' && Array.isArray(s.cols) && s.cols.length >= 3 && (s.timeCourse || TIMECOURSE_TESTS.has(s.test))) {
      const g = Number.isInteger(s.splitGroup) && s.splitGroup >= 0 ? colTitle(s.splitGroup) : '';
      const span = `${colTitle(s.cols[0])} to ${colTitle(s.cols[s.cols.length - 1])}`;
      return g ? `${span} by ${g}` : `${span} (${s.cols.length} timepoints)`;
    }
    if (s.layout === 'wide' && Array.isArray(s.cols) && s.cols.length >= 2) {
      return `${colTitle(s.cols[0])} vs ${colTitle(s.cols[1])} (${nameOf(s.test)})`;
    }
    return nameOf(s.test) || tr('Analysis');
  }
  function cloneJson(v) { try { return v == null ? null : JSON.parse(JSON.stringify(v)); } catch { return null; } }
  function recordAnalysis(p, t, s) {
    if (!p || !s || !s.test || own(s.test)) return;
    if (!Array.isArray(p.analyses)) p.analyses = [];
    const entry = {
      id: p.activeAnalysisId || (P() && P().uid ? P().uid('a-') : 'a-' + Date.now().toString(36)),
      label: analysisLabel(t, s).slice(0, 100),
      test: s.test,
      cfg: {
        layout: s.layout,
        cols: Array.isArray(s.cols) ? s.cols.slice() : null,
        group: s.group,
        measure: s.measure,
        paired: !!s.paired,
        splitGroup: Number.isInteger(s.splitGroup) ? s.splitGroup : -1,
        showLine: s.showLine !== false,
        showBand: s.showBand !== false,
        timeCourse: !!s.timeCourse,
        errorBar: s.errorBar || 'ci95',
        showIndiv: !!s.showIndiv,
      },
      labels: cloneJson(t && t.meta && t.meta.labels),
      picks: cloneJson(p.picks),
      result: cloneJson(p.result),
      figures: cloneJson(p.figures),
      at: Date.now(),
    };
    const idx = p.analyses.findIndex(a => a && a.id === entry.id);
    if (idx >= 0) p.analyses[idx] = entry;
    else p.analyses.push(entry);
    if (p.analyses.length > 30) p.analyses = p.analyses.slice(-30);
    p.activeAnalysisId = entry.id;
  }
  function syncActiveFigures(p) {
    if (!p || !p.activeAnalysisId || !Array.isArray(p.analyses)) return;
    const slot = p.analyses.find(a => a && a.id === p.activeAnalysisId);
    if (slot) slot.figures = cloneJson(p.figures);
  }
  function newAnalysis(mode) {
    const p = P() && P().project(), t = A() && A().table(), s = st();
    if (!p || !s) return;
    /* Preserve current analysis and its figure edits before opening a new slot on the same dataset */
    if (s.test && p.result && p.result.ok) { syncActiveFigures(p); recordAnalysis(p, t, s); }
    p.activeAnalysisId = null;
    p.figures = null;
    P().save();
    if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
    if (mode === 'chooser') {
      if (doc && doc.body && !doc.body.classList.contains('ondata') && A() && A().show) A().show('data');
      openChooser('all');
    } else if (root.TallyIdentify && root.TallyIdentify.show) {
      root.TallyIdentify.show();
    } else {
      openChooser('all');
    }
  }
  function openAnalysis(id, targetView) {
    const p = P() && P().project(), t = A() && A().table(), s = st();
    if (!p || !s || !Array.isArray(p.analyses)) return false;
    const item = p.analyses.find(a => a && a.id === id);
    if (!item) return false;
    if (p.activeAnalysisId && p.activeAnalysisId !== id) syncActiveFigures(p);
    p.activeAnalysisId = item.id;
    s.test = item.test;
    if (item.cfg) {
      s.layout = item.cfg.layout || s.layout;
      s.cols = Array.isArray(item.cfg.cols) ? item.cfg.cols.slice() : s.cols;
      if (typeof item.cfg.group === 'number') s.group = item.cfg.group;
      if (typeof item.cfg.measure === 'number') s.measure = item.cfg.measure;
      s.paired = !!item.cfg.paired;
      s.splitGroup = Number.isInteger(item.cfg.splitGroup) ? item.cfg.splitGroup : -1;
      s.showLine = item.cfg.showLine !== false;
      s.showBand = item.cfg.showBand !== false;
      s.timeCourse = !!item.cfg.timeCourse;
      s.errorBar = item.cfg.errorBar || 'ci95';
      s.showIndiv = !!item.cfg.showIndiv;
    }
    s.reason = ''; s.busy = false; s.guided = false;
    if (t && item.labels && X()) X().ensure(t).labels = cloneJson(item.labels);
    if (item.picks) p.picks = cloneJson(item.picks);
    if (item.result) p.result = cloneJson(item.result);
    p.figures = item.figures ? cloneJson(item.figures) : null;
    P().save();
    if (root.TallyShell && root.TallyShell.flush) root.TallyShell.flush();
    if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
    if (targetView && A() && A().show) A().show(targetView);
    else draw();
    return true;
  }
  function removeAnalysis(id) {
    const p = P() && P().project();
    if (!p || !Array.isArray(p.analyses)) return;
    p.analyses = p.analyses.filter(a => a && a.id !== id);
    if (p.activeAnalysisId === id) p.activeAnalysisId = p.analyses.length ? p.analyses[p.analyses.length - 1].id : null;
    P().save();
    if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
  }
  /* new data with the guided panel closed: the detector's names row is accepted at once (sheet.js arrive), so no page waits for a confirmation
     nobody is asked for; "Check which test to use" still lets the user change it */
  /* fill the room beside the pane, then keep the sheet as it is shown with the project (shell.js flush) */
  function fillSheet() { const t = A() && A().table(); if (!t || !root.Grid || !root.Grid.fill) return; const n = t.cols.length, r = t.rows; root.Grid.fill(); const u = A().table(); if (u && (u.cols.length !== n || u.rows !== r) && root.TallyShell && root.TallyShell.flush) root.TallyShell.flush(); }
  function accept() { const t = A() && A().table(); if (t && X() && X().pending(t)) X().confirm(t); }
  /* the sheet changed: the test shown is run again, after a short pause */
  function changed() {
    const s = st(); if (!s || s.guide) return;
    accept();
    clearTimeout(timer);
    root.requestAnimationFrame(fillSheet);
    if (!s.test) { timer = setTimeout(draw, 200); return; }   /* the ready line follows the sheet */
    timer = setTimeout(() => { const p = P().project(), t = A().table(), s2 = st(); if (p && t && s2 && s2.test && !s2.guide && doc.body.classList.contains('ondata')) go(p, t, s2); else draw(); }, 450);
  }

  /* ---- the guided questions (panel.js) on the same data ---- */
  function setGuide(on) {
    const s = st(); if (!s) return;
    s.guide = !!on;
    if (on) s.guided = true;   /* from now on the labels are the guided panel's: the pane no longer writes its own */
    doc.body.classList.toggle('qguide', s.guide);
    if (bar) { const b = bar.querySelector('.tq-guide'); if (b) b.setAttribute('aria-pressed', String(s.guide)); }
    if (s.guide && root.TallyPanel && root.TallyPanel.refresh) root.TallyPanel.refresh();
    if (!s.guide && doc && doc.body) { doc.body.classList.remove('rp-cellfocus', 'rp-colask'); }
    if (root.Grid && root.Grid.fill) root.Grid.fill();
    if (root.Grid) root.Grid.render(true);
    draw();
  }

  /* Plain-English descriptions for the Summary & data checks items so every option explains itself clearly on hover/click */
  const OWN_INFO = {
    'desc:summary': {
      pic: 'desc',
      what: 'Builds a clean summary table of sample size (n), mean, SD, median, IQR, and range for each group or column.',
      good: 'Getting a quick overview of your numbers before running a statistical test, or preparing Table 1 for a paper.',
      not: 'Testing whether groups differ significantly (use a comparison test for P values).',
    },
    'desc:dist': {
      pic: 'dist',
      what: 'Checks the spread, skewness, and bell-curve shape of your values with histograms, Q-Q plots, and normality checks.',
      good: 'Spotting skewed data, extreme values, or deciding whether a log scale or rank test makes sense.',
      not: 'Replacing scientific judgement or choosing a test solely from a normality P value.',
    },
    'sheet:rules': {
      pic: 'check',
      what: 'Lets you set valid min/max bounds or allowed labels per column so Tally automatically flags impossible entries (such as negative weight or typos).',
      good: 'Catching data-entry typos and out-of-range measurements before analysis.',
      not: 'Deleting data automatically: flagged values stay untouched until you review them.',
    },
    'sheet:checks': {
      pic: 'check',
      what: 'Scans your spreadsheet for duplicates, missing values, mixed text in number columns, and unusual digit patterns.',
      good: 'Auditing a datasheet for hidden formatting mistakes before you analyse or share it.',
      not: 'Comparing experimental groups.',
    },
    'sheet:limits': {
      pic: 'dist',
      what: 'Handles readings below a machine detection limit (such as "<0.5" or "LOD") using proper censored-data summaries instead of guessing zero.',
      good: 'Assays, qPCR, chemistry, or environmental data with below-limit readings.',
      not: 'Data where every reading is an exact measured number.',
    },
    'sheet:multi': {
      pic: 'table',
      what: 'Summarises survey or checklist questions where each person or sample can tick more than one option.',
      good: 'Check-all-that-apply questionnaires or multi-symptom clinical sheets.',
      not: 'Single-choice categories (use Counts and proportions instead).',
    },
  };
  /* Clean schematic illustrations for the focused Test Chooser right-hand explanation pane (static SVG, no user data) */
  const SCHEMATICS = {
    two: '<svg viewBox="0 0 160 80" aria-hidden="true"><line x1="22" y1="68" x2="142" y2="68" stroke="#98a3af" stroke-width="1.5"/><line x1="22" y1="12" x2="22" y2="68" stroke="#98a3af" stroke-width="1.5"/><circle cx="54" cy="48" r="3.2" fill="#0072B2" fill-opacity=".8" stroke="#00456b" stroke-width="1"/><circle cx="62" cy="54" r="3.2" fill="#0072B2" fill-opacity=".8" stroke="#00456b" stroke-width="1"/><circle cx="50" cy="41" r="3.2" fill="#0072B2" fill-opacity=".8" stroke="#00456b" stroke-width="1"/><circle cx="58" cy="46" r="3.2" fill="#0072B2" fill-opacity=".8" stroke="#00456b" stroke-width="1"/><line x1="44" y1="47" x2="68" y2="47" stroke="#1d2b3a" stroke-width="2"/><circle cx="106" cy="27" r="3.2" fill="#D55E00" fill-opacity=".8" stroke="#853a00" stroke-width="1"/><circle cx="114" cy="34" r="3.2" fill="#D55E00" fill-opacity=".8" stroke="#853a00" stroke-width="1"/><circle cx="102" cy="22" r="3.2" fill="#D55E00" fill-opacity=".8" stroke="#853a00" stroke-width="1"/><circle cx="110" cy="29" r="3.2" fill="#D55E00" fill-opacity=".8" stroke="#853a00" stroke-width="1"/><line x1="96" y1="28" x2="120" y2="28" stroke="#1d2b3a" stroke-width="2"/></svg>',
    paired: '<svg viewBox="0 0 160 80" aria-hidden="true"><line x1="22" y1="68" x2="142" y2="68" stroke="#98a3af" stroke-width="1.5"/><line x1="22" y1="12" x2="22" y2="68" stroke="#98a3af" stroke-width="1.5"/><line x1="54" y1="52" x2="108" y2="34" stroke="#98a3af" stroke-width="1.3"/><line x1="54" y1="42" x2="108" y2="24" stroke="#98a3af" stroke-width="1.3"/><line x1="54" y1="58" x2="108" y2="44" stroke="#98a3af" stroke-width="1.3"/><line x1="54" y1="36" x2="108" y2="19" stroke="#98a3af" stroke-width="1.3"/><circle cx="54" cy="52" r="3.2" fill="#0072B2"/><circle cx="54" cy="42" r="3.2" fill="#0072B2"/><circle cx="54" cy="58" r="3.2" fill="#0072B2"/><circle cx="54" cy="36" r="3.2" fill="#0072B2"/><circle cx="108" cy="34" r="3.2" fill="#009E73"/><circle cx="108" cy="24" r="3.2" fill="#009E73"/><circle cx="108" cy="44" r="3.2" fill="#009E73"/><circle cx="108" cy="19" r="3.2" fill="#009E73"/></svg>',
    three: '<svg viewBox="0 0 160 80" aria-hidden="true"><line x1="20" y1="68" x2="144" y2="68" stroke="#98a3af" stroke-width="1.5"/><line x1="20" y1="12" x2="20" y2="68" stroke="#98a3af" stroke-width="1.5"/><circle cx="44" cy="52" r="3" fill="#0072B2"/><circle cx="48" cy="46" r="3" fill="#0072B2"/><line x1="36" y1="49" x2="54" y2="49" stroke="#1d2b3a" stroke-width="2"/><circle cx="82" cy="38" r="3" fill="#009E73"/><circle cx="86" cy="32" r="3" fill="#009E73"/><line x1="74" y1="35" x2="92" y2="35" stroke="#1d2b3a" stroke-width="2"/><circle cx="120" cy="24" r="3" fill="#D55E00"/><circle cx="124" cy="18" r="3" fill="#D55E00"/><line x1="112" y1="21" x2="130" y2="21" stroke="#1d2b3a" stroke-width="2"/></svg>',
    assoc: '<svg viewBox="0 0 160 80" aria-hidden="true"><line x1="22" y1="68" x2="142" y2="68" stroke="#98a3af" stroke-width="1.5"/><line x1="22" y1="12" x2="22" y2="68" stroke="#98a3af" stroke-width="1.5"/><line x1="32" y1="60" x2="132" y2="18" stroke="#1d3a8a" stroke-width="1.8" stroke-dasharray="4 3"/><circle cx="38" cy="57" r="3" fill="#0072B2"/><circle cx="56" cy="52" r="3" fill="#0072B2"/><circle cx="72" cy="42" r="3" fill="#0072B2"/><circle cx="90" cy="39" r="3" fill="#0072B2"/><circle cx="108" cy="28" r="3" fill="#0072B2"/><circle cx="126" cy="21" r="3" fill="#0072B2"/></svg>',
    surv: '<svg viewBox="0 0 160 80" aria-hidden="true"><line x1="22" y1="68" x2="142" y2="68" stroke="#98a3af" stroke-width="1.5"/><line x1="22" y1="12" x2="22" y2="68" stroke="#98a3af" stroke-width="1.5"/><polyline points="22,18 62,18 62,28 96,28 96,40 134,40" fill="none" stroke="#0072B2" stroke-width="2"/><polyline points="22,18 46,18 46,36 78,36 78,52 118,52 118,62 134,62" fill="none" stroke="#D55E00" stroke-width="2"/></svg>',
    table: '<svg viewBox="0 0 160 80" aria-hidden="true"><rect x="30" y="16" width="100" height="48" rx="4" fill="#f6f8fa" stroke="#98a3af" stroke-width="1.5"/><line x1="30" y1="34" x2="130" y2="34" stroke="#98a3af" stroke-width="1.3"/><line x1="80" y1="16" x2="80" y2="64" stroke="#98a3af" stroke-width="1.3"/><rect x="40" y="42" width="28" height="14" rx="2" fill="#0072B2" fill-opacity=".28"/><rect x="90" y="42" width="28" height="14" rx="2" fill="#D55E00" fill-opacity=".28"/></svg>',
    desc: '<svg viewBox="0 0 160 80" aria-hidden="true"><rect x="26" y="16" width="108" height="48" rx="4" fill="#f6f8fa" stroke="#98a3af" stroke-width="1.4"/><line x1="26" y1="30" x2="134" y2="30" stroke="#98a3af" stroke-width="1.4"/><line x1="36" y1="40" x2="72" y2="40" stroke="#0072B2" stroke-width="3" stroke-linecap="round"/><line x1="88" y1="40" x2="122" y2="40" stroke="#5b6775" stroke-width="2" stroke-linecap="round"/><line x1="36" y1="52" x2="64" y2="52" stroke="#009E73" stroke-width="3" stroke-linecap="round"/><line x1="88" y1="52" x2="116" y2="52" stroke="#5b6775" stroke-width="2" stroke-linecap="round"/></svg>',
    dist: '<svg viewBox="0 0 160 80" aria-hidden="true"><line x1="22" y1="68" x2="142" y2="68" stroke="#98a3af" stroke-width="1.5"/><rect x="36" y="54" width="14" height="14" fill="#0072B2" fill-opacity=".35"/><rect x="52" y="38" width="14" height="30" fill="#0072B2" fill-opacity=".55"/><rect x="68" y="22" width="14" height="46" fill="#0072B2" fill-opacity=".75"/><rect x="84" y="30" width="14" height="38" fill="#0072B2" fill-opacity=".55"/><rect x="100" y="48" width="14" height="20" fill="#0072B2" fill-opacity=".35"/><path d="M28,67 Q75,8 132,67" fill="none" stroke="#1d3a8a" stroke-width="1.8"/></svg>',
    check: '<svg viewBox="0 0 160 80" aria-hidden="true"><rect x="32" y="14" width="96" height="52" rx="6" fill="#f6f8fa" stroke="#98a3af" stroke-width="1.5"/><circle cx="52" cy="31" r="6" fill="#009E73" fill-opacity=".2" stroke="#009E73" stroke-width="1.5"/><polyline points="49,31 51,33.5 55.5,28.5" fill="none" stroke="#009E73" stroke-width="1.6"/><line x1="66" y1="31" x2="114" y2="31" stroke="#5b6775" stroke-width="2" stroke-linecap="round"/><circle cx="52" cy="51" r="6" fill="#D55E00" fill-opacity=".2" stroke="#D55E00" stroke-width="1.5"/><line x1="52" y1="48" x2="52" y2="52" stroke="#D55E00" stroke-width="1.6"/><circle cx="52" cy="54.2" r=".8" fill="#D55E00"/><line x1="66" y1="51" x2="104" y2="51" stroke="#5b6775" stroke-width="2" stroke-linecap="round"/></svg>',
    all: '<svg viewBox="0 0 160 80" aria-hidden="true"><rect x="24" y="14" width="48" height="22" rx="4" fill="#e8edf8" stroke="#1d3a8a" stroke-width="1.3"/><rect x="86" y="14" width="50" height="22" rx="4" fill="#f6f8fa" stroke="#98a3af" stroke-width="1.3"/><rect x="24" y="44" width="48" height="22" rx="4" fill="#f6f8fa" stroke="#98a3af" stroke-width="1.3"/><rect x="86" y="44" width="50" height="22" rx="4" fill="#f6f8fa" stroke="#98a3af" stroke-width="1.3"/><line x1="34" y1="25" x2="62" y2="25" stroke="#1d3a8a" stroke-width="2" stroke-linecap="round"/><line x1="96" y1="25" x2="126" y2="25" stroke="#5b6775" stroke-width="2" stroke-linecap="round"/><line x1="34" y1="55" x2="62" y2="55" stroke="#5b6775" stroke-width="2" stroke-linecap="round"/><line x1="96" y1="55" x2="126" y2="55" stroke="#5b6775" stroke-width="2" stroke-linecap="round"/></svg>',
  };
  /* Clean grouped categories for the focused top-row Test Chooser (Summary & data checks FIRST) */
  const CHOOSER_CATS = [
    { id: 'desc', pic: 'desc', icon: 'fdesc', label: 'Summary & data checks', sections: [
      { head: 'Describe your data', items: ['desc:summary', 'desc:dist'] },
      { head: 'Spreadsheet & quality checks', items: ['sheet:rules', 'sheet:checks', 'sheet:limits', 'sheet:multi'] },
      { head: 'Distribution & variance checks', items: ['one_variance', 'distribution_fit', 'bartlett_box', 'mardia', 'box_m'] },
    ] },
    { id: 'two', pic: 'two', icon: 'ftwo', label: 'Compare 2 groups', sections: [
      { head: 'Independent groups', items: ['welch', 'student', 'logwelch', 'mannwhitney', 'brunnermunzel', 'nestedt'] },
      { head: 'Paired (same individuals)', items: ['pairedt', 'logpairedt', 'wilcoxon'] },
      { head: 'One sample & robust tests', items: ['onesample', 'logonesample', 'wilcoxon1', 'yuen', 'kstwo', 'moses', 'wald_wolfowitz'] },
    ] },
    { id: 'three', pic: 'three', icon: 'fthree', label: 'Compare 3+ groups', sections: [
      { head: 'Independent groups', items: ['welchanova', 'anova', 'logwelchanova', 'kruskal', 'nestedanova'] },
      { head: 'Repeated measures', items: ['rmanova', 'logrmanova', 'friedman', 'mixedanova'] },
      { head: 'Two factors & covariates', items: ['twoway', 'logtwoway', 'ancova', 'additive'] },
    ] },
    { id: 'assoc', pic: 'assoc', icon: 'fassoc', label: 'Association & curves', sections: [
      { head: 'Correlation & regression', items: ['pearson', 'spearman', 'regression', 'partial_correlation'] },
      { head: 'Dose-response & method agreement', items: ['fourpl', 'blandaltman', 'kappa', 'wkappa'] },
    ] },
    { id: 'count', pic: 'surv', icon: 'fcount', label: 'Counts & survival', sections: [
      { head: 'Proportions & tables', items: ['fisher', 'chisq', 'mcnemar', 'cochranq', 'binomial', 'chisqgof'] },
      { head: 'Survival & time to event', items: ['kaplanmeier', 'coxinteraction', 'stratlogrank', 'logrank-trend', 'competing'] },
    ] },
    { id: 'all', pic: 'all', icon: 'flist', label: 'All tests', sections: [] },
  ];
  function schematicKey(id, catId) {
    if (OWN_INFO[id]) return OWN_INFO[id].pic;
    if (/paired|rmanova|friedman|mcnemar|cochran|xover/.test(id)) return 'paired';
    if (/kaplan|cox|logrank|surv|competing|frailty/.test(id)) return 'surv';
    if (/pearson|spearman|fourpl|regress|bland|partial/.test(id)) return 'assoc';
    if (/fisher|chisq|binom|kappa|cmh|symmet|roc|auc/.test(id)) return 'table';
    if (/anova|kruskal|twoway|ancova|additive|nestedanova|dunnett|tukey/.test(id)) return 'three';
    if (/variance|dist|bartlett|mardia|box_m/.test(id)) return 'dist';
    if (catId && SCHEMATICS[catId]) return catId;
    return 'two';
  }
  function infoFor(id, catId) {
    if (OWN_INFO[id]) {
      const o = OWN_INFO[id];
      return { name: nameOf(id), pic: o.pic, what: tr(o.what), good: tr(o.good), not: tr(o.not), hasGuide: false };
    }
    const TL = root.TallyTestList, w = TL && TL.WORDS && TL.WORDS[id];
    const clean = s => String(s || '').replace(/\{many\}/g, tr('individuals')).replace(/\{one\}/g, tr('individual')).replace(/\{k\}/g, tr('several'));
    return {
      name: nameOf(id),
      pic: schematicKey(id, catId),
      what: w && w[0] ? clean(tr(w[0])) : tr('Statistical analysis available in Tally.'),
      good: w && w[2] ? clean(tr(w[2])) : '',
      not: w && w[1] ? clean(tr(w[1])) : '',
      hasGuide: !!(root.TallyOnePager && root.TallyOnePager.open),
    };
  }
  function availableId(id) {
    if (own(id)) return true;
    const R = root.TallyResultFamilies;
    return !!(R && R.of && R.of(id));
  }
  function allRegisteredIds() {
    const TL = root.TallyTestList, R = root.TallyResultFamilies;
    const order = (TL && Array.isArray(TL.ORDER) ? TL.ORDER : []).filter(id => R && R.of && R.of(id));
    const seen = new Set(order);
    for (const c of CHOOSER_CATS) for (const sec of c.sections) for (const id of sec.items) if (availableId(id) && !seen.has(id)) { seen.add(id); order.push(id); }
    return order;
  }
  let chooserDlg = null;
  function openChooser(initialCat) {
    if (!doc || !doc.body) return null;
    if (chooserDlg && chooserDlg.isConnected) { chooserDlg.close(); chooserDlg = null; }
    let activeCat = initialCat || 'desc';
    let selectedId = null;
    let query = '';
    const d = el('dialog', { class: 'dlg tc-dlg', 'aria-label': tr('Choose a test'), 'data-test-chooser': '' });
    chooserDlg = d;
    const close = () => { if (d.open) d.close(); };
    /* click outside the modal backdrop closes it immediately */
    d.addEventListener('mousedown', e => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    });
    d.addEventListener('close', () => { d.remove(); if (chooserDlg === d) chooserDlg = null; });
    const searchIn = el('input', { type: 'search', class: 'tc-search', placeholder: tr('Search tests (e.g. t-test, ANOVA, survival, normality)\u2026'), 'aria-label': tr('Search tests') });
    const catHost = el('div', { class: 'tc-cats', role: 'tablist', 'aria-label': tr('Test categories') });
    const listHost = el('div', { class: 'tc-list', role: 'listbox', 'aria-label': tr('Tests') });
    const infoHost = el('div', { class: 'tc-info', 'aria-live': 'polite' });
    const runBtn = el('button', { type: 'button', class: 'btn primary tc-run', disabled: true, text: tr('Run analysis'), onclick: () => { if (!selectedId) return; const id = selectedId; close(); pick(id); } });

    function renderInfo(id) {
      if (!id) {
        put(infoHost, el('div', { class: 'tc-empty' }, el('p', { text: tr('Hover over or click any test on the left to see what it does and when to use it.') })));
        return;
      }
      const info = infoFor(id, activeCat);
      const pic = el('div', { class: 'tc-pic', 'aria-hidden': 'true' });
      pic.innerHTML = SCHEMATICS[info.pic] || SCHEMATICS.two;
      const guideBtn = info.hasGuide
        ? el('button', { type: 'button', class: 'btn primary tc-guide-btn', onclick: () => root.TallyOnePager.open(id) }, ic('info'), el('span', { text: tr('Read full plain-language guide') }))
        : null;
      put(infoHost,
        pic,
        el('h3', { class: 'tc-ititle', text: info.name }),
        el('div', { class: 'tc-block' }, el('span', { class: 'tc-lbl', text: tr('What it does') }), el('p', { text: info.what })),
        info.good ? el('div', { class: 'tc-block' }, el('span', { class: 'tc-lbl', text: tr('Best for') }), el('p', { text: info.good })) : null,
        info.not ? el('div', { class: 'tc-block tc-not' }, el('span', { class: 'tc-lbl', text: tr('Not ideal for') }), el('p', { text: info.not })) : null,
        guideBtn ? el('div', { class: 'tc-guide-wrap' }, guideBtn) : null);
    }

    function sectionsForCurrent() {
      const q = query.trim().toLowerCase();
      if (q) {
        const all = allRegisteredIds().filter(id => {
          const nm = nameOf(id).toLowerCase();
          const info = infoFor(id, null);
          return nm.includes(q) || id.toLowerCase().includes(q) || info.what.toLowerCase().includes(q) || info.good.toLowerCase().includes(q);
        });
        return [{ head: all.length ? tr('Matching tests ({n})', { n: all.length }) : tr('No matching tests'), items: all }];
      }
      if (activeCat === 'all') {
        const all = allRegisteredIds();
        return [{ head: tr('All available tests ({n})', { n: all.length }), items: all }];
      }
      const cat = CHOOSER_CATS.find(c => c.id === activeCat) || CHOOSER_CATS[0];
      return cat.sections.map(sec => ({ head: tr(sec.head), items: sec.items.filter(availableId) })).filter(sec => sec.items.length > 0);
    }

    function renderCats() {
      put(catHost, ...CHOOSER_CATS.map(c => {
        const on = !query.trim() && activeCat === c.id;
        return el('button', { type: 'button', role: 'tab', class: 'tc-cat' + (on ? ' on' : ''), 'aria-selected': String(on),
          onclick: () => { query = ''; searchIn.value = ''; activeCat = c.id; selectedId = null; renderAll(); } },
          el('span', { class: 'tc-clbl', text: tr(c.label) }));
      }));
    }

    function selectItem(id) {
      selectedId = id;
      runBtn.disabled = !selectedId;
      for (const btn of listHost.querySelectorAll('.tc-row')) {
        const on = btn.getAttribute('data-test-id') === id;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-selected', String(on));
      }
      renderInfo(id);
    }

    function renderList() {
      const secs = sectionsForCurrent();
      const allIds = secs.flatMap(s => s.items);
      if (!selectedId || !allIds.includes(selectedId)) selectedId = allIds[0] || null;
      runBtn.disabled = !selectedId;
      const nodes = [];
      for (const sec of secs) {
        nodes.push(el('div', { class: 'tc-sec', text: sec.head }));
        const grid = el('div', { class: 'tc-grid' }, ...sec.items.map(id => {
          const isOn = id === selectedId;
          return el('button', { type: 'button', role: 'option', class: 'tc-row' + (isOn ? ' on' : ''), 'data-test-id': id, 'aria-selected': String(isOn),
            onmouseenter: () => renderInfo(id),
            onfocus: () => renderInfo(id),
            onmouseleave: () => renderInfo(selectedId),
            onclick: () => selectItem(id),
            ondblclick: () => { close(); pick(id); } },
            el('span', { class: 'tc-rname', text: nameOf(id) }),
            el('span', { class: 'tc-ri', title: tr('Hover or select for details'), 'aria-hidden': 'true' }, ic('info')));
        }));
        nodes.push(grid);
      }
      if (!allIds.length) {
        nodes.push(el('p', { class: 'tc-none', text: tr('Try another keyword, or click "Help me choose" below.') }));
      }
      put(listHost, ...nodes);
      renderInfo(selectedId);
    }

    function renderAll() { renderCats(); renderList(); }
    searchIn.addEventListener('input', () => { query = searchIn.value; renderAll(); });
    searchIn.addEventListener('keydown', e => { if (e.key === 'Enter' && selectedId) { e.preventDefault(); const id = selectedId; close(); pick(id); } });

    const head = el('div', { class: 'tc-head' },
      el('h2', { text: tr('Choose a test') }),
      searchIn,
      el('button', { type: 'button', class: 'tc-x', 'aria-label': tr('Close'), onclick: close }, ic('close')));
    const split = el('div', { class: 'tc-split' }, listHost, infoHost);
    const body = el('div', { class: 'tc-body' }, catHost, split);
    const foot = el('div', { class: 'tc-foot' },
      el('button', { type: 'button', class: 'tc-help-btn', onclick: () => { close(); setGuide(true); } }, ic('fguide'), el('span', { text: tr('Not sure? Help me choose') })),
      el('div', { class: 'tc-fbtns' },
        el('button', { type: 'button', class: 'btn', onclick: close, text: tr('Cancel') }),
        runBtn));
    d.replaceChildren(head, body, foot);
    doc.body.append(d);
    renderAll();
    d.showModal();
    searchIn.focus();
    return d;
  }

  /* ---- True cascading desktop Analyse menu (no bubble-button sprawl, quiet hover (i) info card) ---- */
  let activeAnalyseMenu = null;
  function closeAnalyseMenu() {
    if (!activeAnalyseMenu) return;
    activeAnalyseMenu.cleanup();
    activeAnalyseMenu = null;
  }
  function openAnalyseMenu(anchor) {
    if (!doc || !doc.body || !anchor) return;
    if (activeAnalyseMenu && activeAnalyseMenu.anchor === anchor) { closeAnalyseMenu(); return; }
    closeAnalyseMenu();
    const s = st();
    const b = anchor.getBoundingClientRect();
    const rootMenu = el('div', { class: 'am-menu am-root', role: 'menu', 'aria-label': tr('Analyse') });
    const subMenu = el('div', { class: 'am-menu am-sub', role: 'menu', hidden: true });
    const infoPop = el('div', { class: 'am-info', hidden: true });
    const cleanup = () => {
      rootMenu.remove(); subMenu.remove(); infoPop.remove();
      doc.removeEventListener('pointerdown', onOut, true);
      doc.removeEventListener('keydown', onKey);
      anchor.setAttribute('aria-expanded', 'false');
    };
    const onOut = e => {
      if (rootMenu.contains(e.target) || subMenu.contains(e.target) || infoPop.contains(e.target) || anchor.contains(e.target)) return;
      closeAnalyseMenu();
    };
    const onKey = e => { if (e.key === 'Escape') closeAnalyseMenu(); };
    activeAnalyseMenu = { anchor, cleanup };
    anchor.setAttribute('aria-expanded', 'true');

    const placeBeside = (box, refRect, preferRight) => {
      const vw = root.innerWidth || 1280, vh = root.innerHeight || 800;
      const w = box.offsetWidth || 260, h = box.offsetHeight || 200;
      let left = preferRight ? refRect.right + 2 : refRect.left;
      if (left + w > vw - 8) left = Math.max(8, refRect.left - w - 2);
      let top = refRect.top;
      if (top + h > vh - 8) top = Math.max(8, vh - h - 8);
      box.style.left = Math.round(left) + 'px';
      box.style.top = Math.round(top) + 'px';
    };

    const showInfo = (id, catId, rowEl) => {
      const info = infoFor(id, catId);
      const pic = el('div', { class: 'am-pic', 'aria-hidden': 'true' });
      pic.innerHTML = SCHEMATICS[info.pic] || SCHEMATICS.two;
      put(infoPop,
        pic,
        el('div', { class: 'am-ititle', text: info.name }),
        el('p', { class: 'am-ip', text: info.what }),
        info.good ? el('p', { class: 'am-ig' }, el('b', { text: tr('Best for: ') }), info.good) : null,
        info.hasGuide ? el('div', { class: 'am-ifoot', text: tr('Click (i) for the full plain-language guide.') }) : null);
      infoPop.hidden = false;
      const sr = subMenu.getBoundingClientRect();
      const rr = rowEl ? rowEl.getBoundingClientRect() : sr;
      placeBeside(infoPop, { left: sr.left, right: sr.right, top: Math.max(sr.top, rr.top - 16) }, true);
    };

    const openSub = (cat, triggerEl) => {
      for (const r of rootMenu.querySelectorAll('.am-item')) r.classList.toggle('open', r === triggerEl);
      infoPop.hidden = true;
      const nodes = [];
      for (const sec of cat.sections) {
        const items = sec.items.filter(availableId);
        if (!items.length) continue;
        nodes.push(el('div', { class: 'am-sec', text: tr(sec.head) }));
        for (const id of items) {
          const isCur = s && s.test === id;
          const info = infoFor(id, cat.id);
          const iBtn = el('button', { type: 'button', class: 'am-ibtn', title: info.hasGuide ? tr('Open plain-language guide') : tr('Details'), 'aria-label': tr('About {name}', { name: nameOf(id) }),
            onmouseenter: e => { e.stopPropagation(); showInfo(id, cat.id, row); },
            onclick: e => { e.stopPropagation(); if (info.hasGuide) { closeAnalyseMenu(); root.TallyOnePager.open(id); } else showInfo(id, cat.id, row); } }, ic('info'));
          const row = el('div', { class: 'am-srow' + (isCur ? ' cur' : ''), role: 'menuitem', tabindex: '-1',
            onmouseenter: () => showInfo(id, cat.id, row),
            onclick: () => { closeAnalyseMenu(); pick(id); } },
            el('span', { class: 'am-chk', text: isCur ? '\u2713' : '' }),
            el('span', { class: 'am-lbl', text: nameOf(id) }),
            iBtn);
          nodes.push(row);
        }
      }
      put(subMenu, ...nodes);
      subMenu.hidden = false;
      placeBeside(subMenu, triggerEl.getBoundingClientRect(), true);
    };

    const guideRow = el('button', { type: 'button', class: 'am-item am-top' + (s && s.guide ? ' cur' : ''), role: 'menuitem',
      onmouseenter: () => { subMenu.hidden = true; infoPop.hidden = true; for (const r of rootMenu.querySelectorAll('.am-item')) r.classList.remove('open'); },
      onclick: () => { closeAnalyseMenu(); if (!doc.body.classList.contains('ondata') && A() && A().show) A().show('data'); setGuide(!(s && s.guide)); } },
      el('span', { class: 'am-chk', text: s && s.guide ? '\u2713' : '' }),
      el('span', { class: 'am-lbl', text: tr('Help choose a test') }));
    const catRows = CHOOSER_CATS.filter(c => c.id !== 'all').map(cat => {
      const btn = el('button', { type: 'button', class: 'am-item am-has-sub', role: 'menuitem', 'aria-haspopup': 'menu',
        onmouseenter: () => openSub(cat, btn),
        onclick: () => openSub(cat, btn) },
        el('span', { class: 'am-chk', text: '' }),
        el('span', { class: 'am-lbl', text: tr(cat.label) }),
        el('span', { class: 'am-arr', text: '\u25b8', 'aria-hidden': 'true' }));
      return btn;
    });
    const searchRow = el('button', { type: 'button', class: 'am-item', role: 'menuitem',
      onmouseenter: () => { subMenu.hidden = true; infoPop.hidden = true; for (const r of rootMenu.querySelectorAll('.am-item')) r.classList.remove('open'); },
      onclick: () => { closeAnalyseMenu(); if (!doc.body.classList.contains('ondata') && A() && A().show) A().show('data'); openChooser('all'); } },
      el('span', { class: 'am-chk', text: '' }),
      el('span', { class: 'am-lbl', text: tr('Search all tests\u2026') }));
    const clearRow = s && s.test ? el('button', { type: 'button', class: 'am-item am-clear', role: 'menuitem',
      onmouseenter: () => { subMenu.hidden = true; infoPop.hidden = true; },
      onclick: () => { closeAnalyseMenu(); confirmClearAnalysis(); } },
      el('span', { class: 'am-chk', text: '' }),
      el('span', { class: 'am-lbl', text: tr('Clear current analysis') })) : null;

    put(rootMenu, guideRow, el('hr', { class: 'am-hr' }), ...catRows, el('hr', { class: 'am-hr' }), searchRow, clearRow);
    doc.body.append(rootMenu, subMenu, infoPop);
    rootMenu.style.left = Math.max(8, Math.min(b.left, (root.innerWidth || 1280) - 240)) + 'px';
    rootMenu.style.top = Math.round(b.bottom + 2) + 'px';
    doc.addEventListener('pointerdown', onOut, true);
    doc.addEventListener('keydown', onKey);
  }

  /* ---- the bar: hidden in v1 desktop layout (Analyse menu lives in the single top menu bar) ---- */
  function menuFor(f, btn) {
    openChooser(f && f.id ? f.id : 'desc');
    void btn;
  }
  function allTests() {
    openChooser('all');
  }
  function drawBar() {
    if (!bar) return;
    put(bar);
  }

  /* ---- Publication scatter & grouped regression engine (uses verified Stats.linreg & Stats.fSf) ---- */
  const OKABE = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#000000'];
  const NUM_RE = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  function fmtNum(v, k) {
    if (!Number.isFinite(v)) return '';
    if (v === 0) return '0';
    const a = Math.abs(v);
    const s = a >= 1e-4 && a < 1e12 ? String(Number(v.toPrecision(k || 4))) : v.toExponential(2);
    return s.replace(/-/g, '\u2212');
  }
  function fmtP(p) {
    if (!Number.isFinite(p)) return '';
    if (p < 0.0001) return '< 0.0001';
    if (p < 0.001) return '< 0.001';
    return p.toFixed(4);
  }
  function fmtPEq(p) {
    const s = fmtP(p);
    if (!s) return '';
    return s.startsWith('<') ? 'P ' + s : 'P = ' + s;
  }
  function lineBandFor(xs, ys, conf) {
    const S = root.Stats;
    if (!S || !S.linreg || xs.length < 3) return null;
    const f = S.linreg(xs, ys, { conf: conf || 0.95 });
    if (!f || !f.ok) return null;
    const tc = S.tInv(1 - (1 - (conf || 0.95)) / 2, f.df);
    let lo = Infinity, hi = -Infinity;
    for (const v of xs) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const N = 48, band = [];
    for (let i = 0; i < N; i++) {
      const x0 = lo + (hi - lo) * i / (N - 1);
      const fit = f.intercept + f.slope * x0;
      const c = tc * f.s * Math.sqrt(1 / f.n + (x0 - f.mx) ** 2 / f.sxx);
      band.push({ x: x0, fit, ciLo: fit - c, ciHi: fit + c });
    }
    const pr = S.pearson ? S.pearson(xs, ys) : null;
    return { fit: f, r: pr && pr.ok ? pr.r : Math.sign(f.slope) * Math.sqrt(Math.max(0, f.r2)), band };
  }
  function scatterAnalyse(t, cfg) {
    if (!t || !Array.isArray(t.cols)) return null;
    const xj = cfg && Number.isInteger(cfg.x) ? cfg.x : -1;
    const yj = cfg && Number.isInteger(cfg.y) ? cfg.y : -1;
    if (xj < 0 || yj < 0 || xj === yj || !t.cols[xj] || !t.cols[yj]) return null;
    const gj = cfg && Number.isInteger(cfg.group) && cfg.group >= 0 && cfg.group < t.cols.length && cfg.group !== xj && cfg.group !== yj ? cfg.group : -1;
    const leftSet = new Set();
    const leftArr = (t.meta && t.meta.labels && t.meta.labels.sheet && Array.isArray(t.meta.labels.sheet.left)) ? t.meta.labels.sheet.left : [];
    for (const q of leftArr) if (q && (q.col === undefined || q.col === null || q.col === xj || q.col === yj)) leftSet.add(q.row);
    const numAt = (j, r) => {
      const s = String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim();
      return NUM_RE.test(s) ? Number(s) : NaN;
    };
    const isMarkedOut = r => {
      if (leftSet.has(r)) return true;
      if (X() && X().mark) {
        const mx = X().mark(t, r, xj), my = X().mark(t, r, yj);
        if ((mx && (mx.kind === 'out' || mx.kind === 'died')) || (my && (my.kind === 'out' || my.kind === 'died'))) return true;
      }
      return false;
    };
    const allPts = [], byGrp = new Map();
    for (let r = 0; r < t.rows; r++) {
      if (isMarkedOut(r)) continue;
      const xv = numAt(xj, r), yv = numAt(yj, r);
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
      allPts.push({ x: xv, y: yv });
      if (gj >= 0) {
        const gName = String(t.cols[gj].cells[r] == null ? '' : t.cols[gj].cells[r]).trim();
        if (!gName) continue;
        if (!byGrp.has(gName)) byGrp.set(gName, []);
        byGrp.get(gName).push({ x: xv, y: yv });
      }
    }
    if (allPts.length < 3) return null;
    const xTitle = String(t.cols[xj].name || '').trim() || X().letter(xj);
    const yTitle = String(t.cols[yj].name || '').trim() || X().letter(yj);
    const gTitle = gj >= 0 ? String(t.cols[gj].name || '').trim() : '';
    const pooled = lineBandFor(allPts.map(p => p.x), allPts.map(p => p.y), 0.95);
    const grpEntries = gj >= 0 ? [...byGrp.entries()].filter(([, pts]) => pts.length >= 2).slice(0, 8) : [];
    const grouped = grpEntries.length >= 2;
    const series = grouped
      ? grpEntries.map(([name, pts], idx) => {
          const lb = lineBandFor(pts.map(p => p.x), pts.map(p => p.y), 0.95);
          return { name, colour: OKABE[idx % OKABE.length], points: pts, fit: lb ? lb.fit : null, r: lb ? lb.r : NaN, band: lb ? lb.band : null };
        })
      : [{ name: tr('All data'), colour: OKABE[0], points: allPts, fit: pooled ? pooled.fit : null, r: pooled ? pooled.r : NaN, band: pooled ? pooled.band : null }];

    /* Exact ANCOVA homogeneity-of-slopes & parallel-lines elevation F-tests across 2+ groups (via Stats.fSf) */
    let compare = null;
    const validGrps = grouped ? series.filter(s => s.fit && s.fit.ok && s.points.length >= 3) : [];
    if (validGrps.length >= 2 && root.Stats && root.Stats.fSf) {
      let N = 0, sumSxx = 0, sumSxy = 0, sumSyy = 0, sseFull = 0;
      const gAllPts = [];
      for (const s of validGrps) {
        const pts = s.points, n = pts.length;
        N += n;
        let sx = 0, sy = 0;
        for (const p of pts) { sx += p.x; sy += p.y; gAllPts.push(p); }
        const mx = sx / n, my = sy / n;
        let sxx = 0, sxy = 0, syy = 0;
        for (const p of pts) { const dx = p.x - mx, dy = p.y - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
        sumSxx += sxx; sumSxy += sxy; sumSyy += syy;
        const bg = sxx > 0 ? sxy / sxx : 0;
        sseFull += Math.max(0, syy - bg * sxy);
      }
      const k = validGrps.length, dfFull = N - 2 * k, dfRed = N - k - 1;
      if (sumSxx > 0 && dfFull >= 1 && dfRed >= 1) {
        const bCommon = sumSxy / sumSxx;
        const sseRed = Math.max(sseFull, sumSyy - bCommon * sumSxy);
        const ssInt = Math.max(0, sseRed - sseFull);
        const df1 = k - 1;
        const fSlope = sseFull > 0 ? (ssInt / df1) / (sseFull / dfFull) : 0;
        const pSlope = sseFull > 0 ? root.Stats.fSf(fSlope, df1, dfFull) : 1;
        /* Elevation test: common single line on the same grouped points vs parallel lines with separate intercepts */
        let ax = 0, ay = 0;
        for (const p of gAllPts) { ax += p.x; ay += p.y; }
        ax /= N; ay /= N;
        let asxx = 0, asxy = 0, asyy = 0;
        for (const p of gAllPts) { const dx = p.x - ax, dy = p.y - ay; asxx += dx * dx; asxy += dx * dy; asyy += dy * dy; }
        const sseSingle = asxx > 0 ? Math.max(sseRed, asyy - (asxy * asxy) / asxx) : sseRed;
        const ssElev = Math.max(0, sseSingle - sseRed);
        const fElev = sseRed > 0 ? (ssElev / df1) / (sseRed / dfRed) : 0;
        const pElev = sseRed > 0 ? root.Stats.fSf(fElev, df1, dfRed) : 1;
        compare = { k, df1, dfSlope: dfFull, fSlope, pSlope, bCommon, dfElev: dfRed, fElev, pElev };
      }
    }
    return { xj, yj, gj, xTitle, yTitle, gTitle, grouped, nTotal: allPts.length, pooled, series, compare };
  }

  function scatterDrawSvg(an, opts) {
    const F = root.TallyFigures;
    if (!F || !F.make || !an) return null;
    if (!F.make.preset && root.TALLY_FIGURE_PRESET) F.make.preset = root.TALLY_FIGURE_PRESET;
    const o = opts || {};
    const showLine = o.showLine !== false, showBand = o.showBand !== false;
    const wMm = o.widthMm || 118, hMm = o.heightMm || 80;
    const desc = {
      graph: 'relate',
      size: { w: wMm, h: hMm },
      text: { tick: 9, group: 8.5, title: 10 },
      points: { size: 1.85, outline: 'darker', outlineWidth: 0.45, alpha: 0.76 },
      fit: { line: showLine, band: showBand },
      key: { show: an.grouped },
    };
    const data = an.grouped
      ? { series: an.series.map(s => ({ name: s.name, points: s.points, fit: s.band ? { band: s.band } : null })), xTitle: an.xTitle, yTitle: an.yTitle }
      : { points: an.series[0].points, fit: an.series[0].band ? { band: an.series[0].band } : null, xTitle: an.xTitle, yTitle: an.yTitle };
    const r = F.make(desc, data);
    return r && r.ok ? r : null;
  }

  function relateOf(t, p) {
    const s = st();
    const cs = t ? columns(t) : [];
    const nums = cs.filter(c => c.info.kind === 'numbers');
    const grps = cs.filter(groupLike);
    const saved = t && t.meta && t.meta.labels && t.meta.labels.sheet && t.meta.labels.sheet.relate;
    let x = -1, y = -1, group = -1, showLine = true, showBand = true;
    if (saved && Number.isInteger(saved.x) && Number.isInteger(saved.y) && t.cols[saved.x] && t.cols[saved.y]) {
      x = saved.x; y = saved.y;
      group = Number.isInteger(saved.group) && saved.group >= 0 && saved.group < t.cols.length ? saved.group : -1;
      showLine = saved.showLine !== false;
      showBand = saved.showBand !== false;
    } else if (s && Array.isArray(s.cols) && s.cols.length >= 2 && t.cols[s.cols[0]] && t.cols[s.cols[1]]) {
      x = s.cols[0]; y = s.cols[1];
      group = Number.isInteger(s.splitGroup) && s.splitGroup >= 0 && s.splitGroup < t.cols.length ? s.splitGroup : (grps.length ? grps[0].j : -1);
      showLine = s.showLine !== false;
      showBand = s.showBand !== false;
    } else if (p && p.picks && p.picks.regression && t) {
      const yn = p.picks.regression.modelOutcome, xn = Array.isArray(p.picks.regression.modelPredictors) ? p.picks.regression.modelPredictors[0] : '';
      const xi = t.cols.findIndex(c => String(c.name || '').trim() === xn);
      const yi = t.cols.findIndex(c => String(c.name || '').trim() === yn);
      if (xi >= 0 && yi >= 0) { x = xi; y = yi; }
      group = grps.length ? grps[0].j : -1;
    }
    if ((x < 0 || y < 0 || x === y) && nums.length >= 2) {
      x = nums[0].j; y = nums[1].j;
      group = grps.length ? grps[0].j : -1;
    }
    return { x, y, group, showLine, showBand, nums, grps };
  }

  /* ---- Unified publication figure helper: Result, Figures and Report draw the EXACT same SVG via TallyFigurePage.model.draw ---- */
  function renderCaptionRuns(pieces) {
    if (!Array.isArray(pieces) || !pieces.length) return [];
    return pieces.map(x => {
      if (x == null) return '';
      if (typeof x === 'string') return x;
      let node = String(x.text != null ? x.text : '');
      if (x.bold && x.italic) { const b = el('b', {}, el('i', { text: node })); return b; }
      if (x.bold) return el('b', { text: node });
      if (x.italic) return el('i', { text: node });
      return node;
    });
  }
  function drawFigurePage(p, t) {
    const FP = root.TallyFigurePage, F = root.TallyFigures;
    if (!p || !t || !FP || !FP.study || !FP.study.forProject || !FP.model || !F || !F.make || !F.panel) return null;
    if (!F.make.preset && root.TALLY_FIGURE_PRESET) F.make.preset = root.TALLY_FIGURE_PRESET;
    try {
      const study = FP.study.forProject(p, t, null);
      if (!study || study.ok === false || !Array.isArray(study.measures) || !study.measures.length) return null;
      const savedPg = p.figures && p.figures.edited === true ? p.figures.page : null;
      const validSaved = savedPg && Array.isArray(savedPg.figures) && savedPg.figures[savedPg.current]
        && savedPg.figures.every(g => g && Array.isArray(g.panels) && g.panels.every(q => q && study.measures.some(m => m.id === q.measure)));
      const pg = validSaved ? savedPg : FP.model.start(study);
      const fig = pg && pg.figures && pg.figures[pg.current];
      if (!fig) return null;
      const drawn = FP.model.draw(fig, study, F);
      if (!drawn || !drawn.ok) return null;
      return { drawn, fig, pg, study, edited: !!validSaved };
    } catch { return null; }
  }
  function activeFigurePanelD(p) {
    const pg = p && p.figures && p.figures.edited === true ? p.figures.page : null;
    const fig = pg && Array.isArray(pg.figures) ? pg.figures[pg.current] : null;
    return fig && Array.isArray(fig.panels) && fig.panels[0] && fig.panels[0].d ? fig.panels[0].d : null;
  }
  function syncFigurePanelPatch(p, t, patchFn, resetIfMismatch) {
    const FP = root.TallyFigurePage;
    if (!p || !t || !FP || !FP.study || !FP.study.forProject || !FP.model) return;
    try {
      const study = FP.study.forProject(p, t, null);
      if (!study || study.ok === false || !Array.isArray(study.measures) || !study.measures.length) return;
      const curPg = p.figures && p.figures.page;
      const valid = !resetIfMismatch && curPg && Array.isArray(curPg.figures) && curPg.figures[curPg.current]
        && curPg.figures.every(g => g && Array.isArray(g.panels) && g.panels.every(q => q && study.measures.some(m => m.id === q.measure)));
      const pg = valid ? cloneJson(curPg) : FP.model.start(study);
      const fig = pg && pg.figures && pg.figures[pg.current];
      if (!fig || !Array.isArray(fig.panels) || !fig.panels[0]) return;
      fig.panels[0].d = Object.assign({}, fig.panels[0].d);
      if (typeof patchFn === 'function') patchFn(fig.panels[0].d, fig, study);
      p.figures = Object.assign({}, p.figures, { page: pg, edited: true });
      syncActiveFigures(p);
      P().save();
    } catch { /* ignore if study cannot build */ }
  }

  function renderScatterWidget(t, p, opts) {
    const o = opts || {};
    const rel = relateOf(t, p);
    const savedD = activeFigurePanelD(p);
    if (savedD) {
      if (savedD.swapXY === true) { const tmp = rel.x; rel.x = rel.y; rel.y = tmp; }
      if (Number.isInteger(savedD.splitGroup) && savedD.splitGroup >= -1 && savedD.splitGroup < t.cols.length) rel.group = savedD.splitGroup;
      if (savedD.fit && typeof savedD.fit.line === 'boolean') rel.showLine = savedD.fit.line;
      if (savedD.fit && typeof savedD.fit.band === 'boolean') rel.showBand = savedD.fit.band;
      if (savedD.graph === 'scatter') rel.showLine = false;
    }
    if (rel.x < 0 || rel.y < 0) return null;
    const an = scatterAnalyse(t, rel);
    if (!an) return null;
    const unified = !o.compact ? drawFigurePage(p, t) : null;
    const drawn = unified ? unified.drawn : scatterDrawSvg(an, { showLine: rel.showLine, showBand: rel.showBand, widthMm: o.compact ? 110 : 124, heightMm: o.compact ? 76 : 84 });
    const name = j => (t.cols[j] && String(t.cols[j].name || '').trim()) || X().letter(j);

    const applyRel = patch => {
      const next = Object.assign({ x: rel.x, y: rel.y, group: rel.group, showLine: rel.showLine, showBand: rel.showBand }, patch);
      if (next.x === next.y) { const alt = rel.nums.find(c => c.j !== next.x); if (alt) next.y = alt.j; }
      const colsChanged = next.x !== rel.x || next.y !== rel.y;
      const s = st();
      if (s) {
        s.cols = [next.x, next.y];
        s.splitGroup = next.group;
        s.showLine = next.showLine;
        s.showBand = next.showBand;
      }
      if (t && X()) {
        const m = X().ensure(t);
        m.labels = m.labels || { sheet: { layout: 'wide', paired: true, together: false }, cols: t.cols.map(() => ({ role: 'none' })) };
        m.labels.sheet = Object.assign({}, m.labels.sheet, { relate: next });
        if (next.group >= 0 && m.labels.cols[next.group] && m.labels.cols[next.group].role === 'none') m.labels.cols[next.group] = { role: 'given' };
      }
      if (p && s && s.test === 'regression' && t.cols[next.x] && t.cols[next.y]) {
        p.picks = Object.assign({}, p.picks, { regression: { modelOutcome: String(t.cols[next.y].name || '').trim(), modelPredictors: [String(t.cols[next.x].name || '').trim()] } });
      }
      syncFigurePanelPatch(p, t, d => {
        d.swapXY = false;
        d.splitGroup = next.group;
        d.graph = next.showLine ? 'fit' : 'scatter';
        d.fit = Object.assign({}, d.fit, { line: next.showLine, band: next.showBand });
      }, colsChanged);
      if (typeof o.onUpdate === 'function') o.onUpdate(next);
    };

    const mkSel = (lbl, val, optsList, onCh) => {
      const s = el('select', { class: 'sc-sel', 'aria-label': lbl, onchange: e => onCh(e.currentTarget.value) },
        optsList.map(([v, txt]) => el('option', { value: String(v), text: txt })));
      s.value = String(val);
      return el('label', { class: 'sc-fld' }, el('span', { text: lbl }), s);
    };

    const controls = el('div', { class: 'sc-bar' },
      mkSel(tr('X axis'), rel.x, rel.nums.map(c => [c.j, name(c.j)]), v => applyRel({ x: Number(v) })),
      el('button', { type: 'button', class: 'btn sc-swap', title: tr('Exchange X and Y axes'), onclick: () => applyRel({ x: rel.y, y: rel.x }), text: tr('Swap X \u2194 Y') }),
      mkSel(tr('Y axis'), rel.y, rel.nums.map(c => [c.j, name(c.j)]), v => applyRel({ y: Number(v) })),
      rel.grps.length ? mkSel(tr('Split by'), rel.group, [[-1, tr('All together')], ...rel.grps.map(c => [c.j, name(c.j)])], v => applyRel({ group: Number(v) })) : null,
      el('label', { class: 'sc-chk' },
        (() => { const cb = el('input', { type: 'checkbox', onchange: e => applyRel({ showLine: e.currentTarget.checked }) }); cb.checked = rel.showLine; return cb; })(),
        el('span', { text: tr('Trend line') })),
      el('label', { class: 'sc-chk' },
        (() => { const cb = el('input', { type: 'checkbox', onchange: e => applyRel({ showBand: e.currentTarget.checked }) }); cb.checked = rel.showBand; return cb; })(),
        el('span', { text: tr('95% band') })));

    const figCap = unified && Array.isArray(unified.drawn.caption) && unified.drawn.caption.length
      ? el('figcaption', { class: 'sc-figcap' }, ...renderCaptionRuns(unified.drawn.caption))
      : null;
    const figBox = drawn ? el('figure', { class: 'sc-figbox' }, el('div', { class: 'svgbox', svg: drawn.svg }), figCap) : null;

    /* Per-group regression & correlation table */
    const mkSlopeCell = f => {
      if (!f) return el('td', { text: '' });
      const ci = Array.isArray(f.ciSlope) ? `(${fmtNum(f.ciSlope[0], 3)} to ${fmtNum(f.ciSlope[1], 3)})` : '';
      return el('td', { class: 'nw' }, el('span', { text: fmtNum(f.slope, 3) }), ci ? el('span', { class: 'sc-ci', text: ci }) : null);
    };
    const rows = an.series.map(s => {
      const f = s.fit;
      return el('tr', {},
        el('th', { class: 'nw' }, el('span', { class: 'sc-dot', style: { backgroundColor: s.colour } }), s.name),
        el('td', { class: 'nw', text: String(s.points.length) }),
        mkSlopeCell(f),
        el('td', { class: 'nw', text: f ? fmtNum(f.intercept, 3) : '' }),
        el('td', { class: 'nw', text: f ? f.r2.toFixed(3) : '' }),
        el('td', { class: 'nw', text: Number.isFinite(s.r) ? fmtNum(s.r, 3) : '' }),
        el('td', { class: 'nw', text: f ? fmtP(f.p) : '' }));
    });
    if (an.grouped && an.pooled && an.pooled.fit) {
      const f = an.pooled.fit;
      rows.push(el('tr', { class: 'sc-allrow' },
        el('th', { class: 'nw', text: tr('All combined') }),
        el('td', { class: 'nw', text: String(an.nTotal) }),
        mkSlopeCell(f),
        el('td', { class: 'nw', text: fmtNum(f.intercept, 3) }),
        el('td', { class: 'nw', text: f.r2.toFixed(3) }),
        el('td', { class: 'nw', text: fmtNum(an.pooled.r, 3) }),
        el('td', { class: 'nw', text: fmtP(f.p) })));
    }
    const regTitle = an.grouped
      ? tr('Regression summary by {g}', { g: an.gTitle || tr('group') })
      : tr('Regression summary');
    const regNote = tr('Slope (95% CI) is the estimated change in {y} per 1-unit increase in {x}; R\u00b2 is the share of variation explained by the line; r is Pearson\u2019s correlation.', { y: an.yTitle, x: an.xTitle });
    const statsTable = el('div', { class: 'sc-twrap' },
      el('table', { class: 'rtab sc-tbl' },
        el('caption', { class: 'rtab-cap', text: regTitle }),
        el('thead', {}, el('tr', {},
          el('th', { text: an.grouped ? (an.gTitle || tr('Group')) : tr('Series') }),
          el('th', { text: 'n' }),
          el('th', { text: tr('Slope (95% CI)') }),
          el('th', { text: tr('Intercept') }),
          el('th', { text: 'R\u00b2' }),
          el('th', { text: 'r' }),
          el('th', { text: 'P' }))),
        el('tbody', {}, ...rows)),
      el('p', { class: 'rtab-note', text: regNote }));

    /* Prism-style comparison of slopes and elevations when split by group */
    let cmpEl = null;
    if (an.compare) {
      const c = an.compare;
      const slopeDiff = c.pSlope < 0.05
        ? tr('Slopes differed between {g} groups (F({d1}, {d2}) = {f}, {p}).', { g: an.gTitle || tr('the'), d1: c.df1, d2: c.dfSlope, f: fmtNum(c.fSlope, 3), p: fmtPEq(c.pSlope) })
        : tr('No clear difference in slope between {g} groups (F({d1}, {d2}) = {f}, {p}); common slope = {b}.', { g: an.gTitle || tr('the'), d1: c.df1, d2: c.dfSlope, f: fmtNum(c.fSlope, 3), p: fmtPEq(c.pSlope), b: fmtNum(c.bCommon, 3) });
      const elevDiff = c.pElev < 0.05
        ? tr('Group line elevations (intercepts) differed strongly at the same {x} (F({d1}, {d2}) = {f}, {p}).', { x: an.xTitle, d1: c.df1, d2: c.dfElev, f: fmtNum(c.fElev, 3), p: fmtPEq(c.pElev) })
        : tr('No clear difference in line elevation between groups at the same {x} (F({d1}, {d2}) = {f}, {p}).', { x: an.xTitle, d1: c.df1, d2: c.dfElev, f: fmtNum(c.fElev, 3), p: fmtPEq(c.pElev) });
      cmpEl = el('div', { class: 'sc-cmp' },
        el('p', { text: slopeDiff }),
        el('p', { text: elevDiff }));
    }

    return el('div', { class: 'sc-widget' }, controls, figBox, statsTable, cmpEl);
  }

  /* ---- Publication multi-timepoint / growth-curve engine (uses verified Stats.describe, Stats.tInv, Stats.welch, Stats.welchAnova, Stats.holm) ---- */
  function timeCourseOf(t) {
    if (!t || !Array.isArray(t.cols)) return null;
    const L = t.meta && t.meta.labels;
    const tc = L && L.sheet && L.sheet.timeCourse;
    if (tc && Array.isArray(tc.cols)) {
      const valid = tc.cols.filter(j => Number.isInteger(j) && j >= 0 && j < t.cols.length);
      if (valid.length >= 2) return { cols: valid, group: Number.isInteger(tc.group) ? tc.group : -1, errorBar: tc.errorBar || 'ci95', showIndiv: !!tc.showIndiv };
    }
    const s = st();
    if (s && s.layout === 'wide' && Array.isArray(s.cols) && s.cols.length >= 3) {
      return { cols: s.cols.slice(), group: Number.isInteger(s.splitGroup) ? s.splitGroup : -1, errorBar: s.errorBar || 'ci95', showIndiv: !!s.showIndiv };
    }
    if (L && L.sheet && L.sheet.layout === 'wide' && Array.isArray(L.cols)) {
      const mCols = L.cols.map((c, j) => (c && c.role === 'measure' ? j : -1)).filter(j => j >= 0);
      if (mCols.length >= 3) {
        const grp = columns(t).filter(c => !mCols.includes(c.j) && groupLike(c))[0];
        return { cols: mCols, group: grp ? grp.j : -1, errorBar: 'ci95', showIndiv: false };
      }
    }
    return null;
  }
  function timeCourseAnalyse(t, cfg) {
    if (!t || !Array.isArray(t.cols) || !cfg || !Array.isArray(cfg.cols) || cfg.cols.length < 2) return null;
    const S = root.Stats;
    const cols = cfg.cols.filter(j => Number.isInteger(j) && j >= 0 && j < t.cols.length);
    if (cols.length < 2) return null;
    const colSet = new Set(cols);
    const gj = Number.isInteger(cfg.group) && cfg.group >= 0 && cfg.group < t.cols.length && !colSet.has(cfg.group) ? cfg.group : -1;
    const eb = ['ci95', 'sd', 'iqr', 'none'].includes(cfg.errorBar) ? cfg.errorBar : 'ci95';
    const leftWhole = new Set(), leftCell = new Set();
    const leftArr = (t.meta && t.meta.labels && t.meta.labels.sheet && Array.isArray(t.meta.labels.sheet.left)) ? t.meta.labels.sheet.left : [];
    for (const q of leftArr) {
      if (!q || !Number.isInteger(q.row)) continue;
      if (q.col === undefined || q.col === null) leftWhole.add(q.row);
      else leftCell.add(q.row + ',' + q.col);
    }
    const isOut = (r, j) => {
      if (leftWhole.has(r) || leftCell.has(r + ',' + j)) return true;
      if (X() && X().mark) {
        const mk = X().mark(t, r, j);
        if (mk && (mk.kind === 'out' || mk.kind === 'died')) return true;
      }
      return false;
    };
    const numAt = (r, j) => {
      if (isOut(r, j)) return NaN;
      const s = String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim();
      return NUM_RE.test(s) ? Number(s) : NaN;
    };
    const activeRows = [];
    for (let r = 0; r < t.rows; r++) {
      if (leftWhole.has(r)) continue;
      if (cols.some(j => Number.isFinite(numAt(r, j)))) activeRows.push(r);
    }
    if (activeRows.length < 2) return null;
    const byGrp = new Map();
    if (gj >= 0) {
      for (const r of activeRows) {
        const gn = String(t.cols[gj].cells[r] == null ? '' : t.cols[gj].cells[r]).trim();
        if (!gn) continue;
        if (!byGrp.has(gn)) byGrp.set(gn, []);
        byGrp.get(gn).push(r);
      }
    }
    const grpEntries = gj >= 0 ? [...byGrp.entries()].filter(([, rs]) => rs.length >= 1).slice(0, 8) : [];
    const grouped = grpEntries.length >= 2;
    const rawSeries = grouped ? grpEntries : [[tr('All data'), activeRows]];
    const categories = cols.map(j => String(t.cols[j].name || '').replace(/\s*\([^()]*\)\s*$/, '').trim() || X().letter(j));
    const units = [...new Set(cols.map(j => {
      const m = t.meta && t.meta.cols && t.meta.cols[j];
      if (m && m.unit) return m.unit;
      const u = /\(([^()]{1,24})\)\s*$/.exec(String(t.cols[j].name || ''));
      return u ? u[1].trim() : '';
    }).filter(Boolean))];
    const yUnit = units.length === 1 ? units[0] : '';
    const gTitle = gj >= 0 ? String(t.cols[gj].name || '').replace(/\s*\([^()]*\)\s*$/, '').trim() : '';
    /* Extract common time prefix ("Day 1".."Day 8" -> xLabel: "Day", tickLabels: ["1".."8"]) and measurement word */
    const splitTime = raw => {
      if (raw.length < 2) return { xLabel: tr('Timepoint'), ticks: raw };
      const re = /^(day|days|week|weeks|wk|hour|hours|hr|hrs|minute|minutes|min|month|months|year|years|yr|timepoint|time|t|d|w|h)\s*[-_#:]?\s*([0-9]+(?:\.[0-9]+)?)$/i;
      const m0 = re.exec(raw[0]);
      if (!m0) return { xLabel: tr('Timepoint'), ticks: raw };
      const p0 = m0[1].toLowerCase().replace(/s$/, ''), ticks = [];
      for (const s of raw) { const m = re.exec(s); if (!m || m[1].toLowerCase().replace(/s$/, '') !== p0) return { xLabel: tr('Timepoint'), ticks: raw }; ticks.push(m[2]); }
      const NICE = { day: 'Day', week: 'Week', wk: 'Week', hour: 'Hour', hr: 'Hour', minute: 'Minute', min: 'Minute', month: 'Month', year: 'Year', yr: 'Year', timepoint: 'Timepoint', time: 'Time', t: 'Time', d: 'Day', w: 'Week', h: 'Hour' };
      return { xLabel: NICE[p0] || (p0[0].toUpperCase() + p0.slice(1)), ticks };
    };
    const tcTime = splitTime(categories);
    const yWord = (() => {
      for (const j of cols) { const m = t.meta && t.meta.cols && t.meta.cols[j] && t.meta.cols[j].info && t.meta.cols[j].info.measured; if (m && String(m).trim()) return String(m).trim(); }
      const p0 = P() && P().project ? P().project() : null;
      if (p0 && p0.plan && p0.plan.answers && p0.plan.answers.measure) return String(p0.plan.answers.measure).trim();
      if (/^(pg|ng|µg|ug|mg|g|kg)$/i.test(yUnit)) return tr('Mass');
      return tr('Measurement');
    })();
    /* Count rows with died marks vs finished-early/excluded marks separately */
    const rowStatus = { diedRows: 0, earlyRows: 0 };
    for (const r of activeRows) {
      if (cols.every(j => Number.isFinite(numAt(r, j)))) continue;
      let hasDied = false, hasEarly = false;
      for (const j of cols) {
        const mk = X() && X().mark ? X().mark(t, r, j) : null;
        if (mk && mk.kind === 'died') hasDied = true;
        else if (mk && mk.kind === 'out') hasEarly = true;
      }
      if (hasDied) rowStatus.diedRows++;
      else if (hasEarly || cols.some(j => !Number.isFinite(numAt(r, j)))) rowStatus.earlyRows++;
    }

    const summarise = vals => {
      const n = vals.length;
      if (!n) return null;
      const d = S && S.describe ? S.describe(vals) : null;
      const mean = d ? d.mean : vals.reduce((a, b) => a + b, 0) / n;
      const sd = d && Number.isFinite(d.sd) ? d.sd : 0;
      const median = d && Number.isFinite(d.median) ? d.median : mean;
      const q1 = d && Number.isFinite(d.q1) ? d.q1 : median;
      const q3 = d && Number.isFinite(d.q3) ? d.q3 : median;
      const tc95 = n >= 2 && S && S.tInv ? S.tInv(0.975, n - 1) : 1.96;
      const ciHalf = n >= 2 ? tc95 * sd / Math.sqrt(n) : 0;
      const y = eb === 'iqr' ? median : mean;
      const lo = eb === 'iqr' ? q1 : eb === 'sd' ? mean - sd : eb === 'none' ? mean : mean - ciHalf;
      const hi = eb === 'iqr' ? q3 : eb === 'sd' ? mean + sd : eb === 'none' ? mean : mean + ciHalf;
      return { n, mean, sd, ciHalf, median, q1, q3, y, lo, hi, vals };
    };
    const series = rawSeries.map(([name, rows], gi) => {
      const points = cols.map((j, ci) => {
        const vals = rows.map(r => numAt(r, j)).filter(Number.isFinite);
        const s0 = summarise(vals);
        return s0 ? Object.assign({ ci, col: j }, s0) : { ci, col: j, n: 0, vals: [] };
      });
      const tracks = rows.map(r => cols.map((j, ci) => { const v = numAt(r, j); return Number.isFinite(v) ? { ci, y: v } : null; }).filter(Boolean)).filter(tr => tr.length >= 2);
      return { name, colour: OKABE[gi % OKABE.length], totalRows: rows.length, points, tracks };
    });

    /* Per-timepoint between-group comparison using verified Stats.welch (2 groups) or Stats.welchAnova (3+ groups) + Holm adjustment */
    const perTime = cols.map((j, ci) => {
      const missing = activeRows.length - series.reduce((a, s) => a + (s.points[ci] ? s.points[ci].n : 0), 0);
      const out = { ci, col: j, label: categories[ci], missing, diff: NaN, ciLo: NaN, ciHi: NaN, pRaw: NaN, pAdj: NaN, method: '' };
      if (!grouped || !S) return out;
      if (series.length === 2 && S.welch) {
        const a = series[0].points[ci].vals, b = series[1].points[ci].vals;
        if (a.length >= 2 && b.length >= 2) {
          const w = S.welch(a, b);
          if (w && w.ok) {
            out.diff = w.diff;
            out.ciLo = w.ci ? w.ci[0] : NaN;
            out.ciHi = w.ci ? w.ci[1] : NaN;
            out.pRaw = w.p;
            out.method = 'welch';
          }
        }
      } else if (series.length >= 3 && S.welchAnova) {
        /* only groups with 2 or more readings can be tested: those left out are named, never silently dropped from an all-group claim (16 Dec 2026) */
        const ok = series.filter(s => s.points[ci].vals.length >= 2);
        out.tested = ok.map(s => s.name);
        out.excluded = series.filter(s => s.points[ci].vals.length < 2).map(s => ({ name: s.name, n: s.points[ci].vals.length }));
        if (ok.length === 2 && S.welch) {
          const w = S.welch(ok[0].points[ci].vals, ok[1].points[ci].vals);
          if (w && w.ok) { out.pRaw = w.p; out.method = 'welch'; }
        } else if (ok.length >= 3) {
          const w = S.welchAnova(ok.map(s => s.points[ci].vals));
          if (w && w.ok) { out.pRaw = w.p; out.method = 'welchanova'; }
        }
      }
      return out;
    });
    const tested = perTime.filter(x => Number.isFinite(x.pRaw));
    if (tested.length && S && S.holm) {
      const adj = S.holm(tested.map(x => x.pRaw));
      const pList = Array.isArray(adj) ? adj : (adj && Array.isArray(adj.adjusted) ? adj.adjusted : (adj && Array.isArray(adj.p) ? adj.p : []));
      tested.forEach((x, idx) => { x.pAdj = Number.isFinite(pList[idx]) ? pList[idx] : x.pRaw; });
    } else {
      tested.forEach(x => { x.pAdj = x.pRaw; });
    }
    const completeRows = activeRows.filter(r => cols.every(j => Number.isFinite(numAt(r, j)))).length;
    return { cols, categories, tickLabels: tcTime.ticks, xLabel: tcTime.xLabel, yWord, yUnit, gTitle, group: gj, grouped, errorBar: eb, showIndiv: !!cfg.showIndiv, activeRows: activeRows.length, completeRows, diedRows: rowStatus.diedRows, earlyRows: rowStatus.earlyRows, series, perTime };
  }
  function timeCourseDrawSvg(an, opts) {
    if (!an || !an.series.length) return '';
    const compact = !!(opts && opts.compact);
    const W = compact ? 360 : 470, H = compact ? 240 : 300;
    const padL = compact ? 50 : 58, padR = compact ? 14 : 18;
    const padT = an.grouped ? (compact ? 32 : 36) : (compact ? 14 : 18);
    const padB = compact ? 40 : 46;
    let yLo = Infinity, yHi = -Infinity;
    for (const s of an.series) {
      for (const p of s.points) {
        if (!p.n) continue;
        if (p.lo < yLo) yLo = p.lo;
        if (p.hi > yHi) yHi = p.hi;
      }
      if (an.showIndiv) {
        for (const tr of s.tracks) for (const q of tr) { if (q.y < yLo) yLo = q.y; if (q.y > yHi) yHi = q.y; }
      }
    }
    if (!Number.isFinite(yLo) || !Number.isFinite(yHi)) return '';
    const ySpan = yHi - yLo || Math.abs(yHi) || 1;
    const yMin = yLo >= 0 && yLo < ySpan * 0.35 ? 0 : yLo - ySpan * 0.08;
    const yMax = yHi + ySpan * 0.16;
    const niceTicks = (a, b, count) => {
      const span = Math.max(1e-9, b - a), raw = span / Math.max(2, count || 5);
      const pow = Math.pow(10, Math.floor(Math.log10(raw)));
      const step = [1, 2, 2.5, 5, 10].find(m => m * pow >= raw) * pow || raw;
      const start = Math.floor(a / step) * step, end = Math.ceil(b / step) * step;
      const out = [];
      for (let v = start, guard = 0; v <= end + step * 1e-6 && guard < 20; v += step, guard++) out.push(Number(v.toPrecision(12)));
      return out.length >= 2 ? out : [a, b];
    };
    const yTicks = niceTicks(yMin, yMax, compact ? 4 : 5);
    const yA = yTicks[0], yB = yTicks[yTicks.length - 1];
    const k = an.categories.length;
    const sx = ci => padL + (k === 1 ? (W - padL - padR) / 2 : (ci / (k - 1)) * (W - padL - padR));
    const sy = v => H - padB - ((v - yA) / (yB - yA || 1)) * (H - padT - padB);
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const fsTick = compact ? 10 : 11.5, fsLbl = compact ? 11.5 : 13;
    let svg = `<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>`;
    /* Standardised Tally publication style: NO gridlines, crisp 1.5px axes, bold axis labels */
    for (const yv of yTicks) {
      const yy = sy(yv);
      svg += `<line x1="${padL - 4}" y1="${yy.toFixed(1)}" x2="${padL}" y2="${yy.toFixed(1)}" stroke="#000000" stroke-width="1.4"/>`
        + `<text x="${padL - 7}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="${fsTick}" fill="#000000">${esc(fmtNum(yv, 4))}</text>`;
    }
    svg += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#000000" stroke-width="1.6"/>`
      + `<line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#000000" stroke-width="1.6"/>`;
    const dodge = an.grouped ? (compact ? 3 : 4) : 0;
    const cap = compact ? 3.2 : 4;
    if (an.showIndiv) {
      an.series.forEach((s, gi) => {
        const dx = (gi - (an.series.length - 1) / 2) * dodge;
        for (const tr of s.tracks.slice(0, 120)) {
          const d = tr.map((q, i) => `${i ? 'L' : 'M'}${(sx(q.ci) + dx).toFixed(1)} ${sy(q.y).toFixed(1)}`).join('');
          svg += `<path d="${d}" fill="none" stroke="${s.colour}" stroke-opacity="0.18" stroke-width="1"/>`;
        }
      });
    }
    an.series.forEach((s, gi) => {
      const dx = (gi - (an.series.length - 1) / 2) * dodge;
      const valid = s.points.filter(p => p.n > 0);
      if (an.errorBar !== 'none') {
        for (const p of valid) {
          if (p.hi <= p.lo) continue;
          const px = sx(p.ci) + dx, yL = sy(p.lo), yH = sy(p.hi);
          svg += `<line x1="${px.toFixed(1)}" y1="${yH.toFixed(1)}" x2="${px.toFixed(1)}" y2="${yL.toFixed(1)}" stroke="${s.colour}" stroke-width="${compact ? 1.5 : 1.7}"/>`
            + `<line x1="${(px - cap).toFixed(1)}" y1="${yH.toFixed(1)}" x2="${(px + cap).toFixed(1)}" y2="${yH.toFixed(1)}" stroke="${s.colour}" stroke-width="${compact ? 1.3 : 1.5}"/>`
            + `<line x1="${(px - cap).toFixed(1)}" y1="${yL.toFixed(1)}" x2="${(px + cap).toFixed(1)}" y2="${yL.toFixed(1)}" stroke="${s.colour}" stroke-width="${compact ? 1.3 : 1.5}"/>`;
        }
      }
      if (valid.length >= 2) {
        const d = valid.map((p, i) => `${i ? 'L' : 'M'}${(sx(p.ci) + dx).toFixed(1)} ${sy(p.y).toFixed(1)}`).join('');
        svg += `<path d="${d}" fill="none" stroke="${s.colour}" stroke-width="${compact ? 2.1 : 2.3}" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      for (const p of valid) {
        svg += `<circle cx="${(sx(p.ci) + dx).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="${compact ? 3.3 : 3.8}" fill="${s.colour}" stroke="#ffffff" stroke-width="0.9"/>`;
      }
    });
    /* Mark Holm-adjusted significant timepoints cleanly above the highest error bar */
    if (an.grouped) {
      for (const pt of an.perTime) {
        if (!Number.isFinite(pt.pAdj) || pt.pAdj >= 0.05) continue;
        const stars = pt.pAdj < 0.001 ? '***' : pt.pAdj < 0.01 ? '**' : '*';
        let topV = -Infinity;
        for (const s of an.series) { const p = s.points[pt.ci]; if (p && p.n && p.hi > topV) topV = p.hi; }
        if (Number.isFinite(topV)) {
          const yy = Math.max(padT + 10, sy(topV) - 8);
          svg += `<text x="${sx(pt.ci).toFixed(1)}" y="${yy.toFixed(1)}" text-anchor="middle" font-size="${compact ? 11 : 12.5}" font-weight="700" fill="#000000">${stars}</text>`;
        }
      }
    }
    const ticksX = an.tickLabels || an.categories;
    const stepX = k > (compact ? 8 : 14) ? Math.ceil(k / (compact ? 7 : 12)) : 1;
    for (let ci = 0; ci < k; ci++) {
      const xx = sx(ci);
      svg += `<line x1="${xx.toFixed(1)}" y1="${H - padB}" x2="${xx.toFixed(1)}" y2="${H - padB + 4}" stroke="#000000" stroke-width="1.4"/>`;
      if (ci % stepX === 0 || ci === k - 1) {
        svg += `<text x="${xx.toFixed(1)}" y="${H - padB + (compact ? 16 : 18)}" text-anchor="middle" font-size="${fsTick}" font-weight="600" fill="#000000">${esc(String(ticksX[ci]).slice(0, compact ? 10 : 14))}</text>`;
      }
    }
    if (an.grouped) {
      let lx = padL;
      const ly = compact ? 15 : 18;
      for (const s of an.series) {
        svg += `<line x1="${lx}" y1="${ly - 4}" x2="${lx + 16}" y2="${ly - 4}" stroke="${s.colour}" stroke-width="2.2" stroke-linecap="round"/>`
          + `<circle cx="${lx + 8}" cy="${ly - 4}" r="3.2" fill="${s.colour}" stroke="#fff" stroke-width="0.8"/>`
          + `<text x="${lx + 21}" y="${ly}" font-size="${fsTick}" font-weight="600" fill="#000000">${esc(s.name)} (n=${s.totalRows})</text>`;
        lx += 44 + (s.name.length + String(s.totalRows).length) * (compact ? 6.2 : 6.8);
      }
    }
    const yTitle = an.yUnit ? `${an.yWord} (${an.yUnit})` : an.yWord;
    svg += `<text x="${(padL + W - padR) / 2}" y="${H - 6}" text-anchor="middle" font-size="${fsLbl}" font-weight="700" fill="#000000">${esc(an.xLabel || tr('Timepoint'))}</text>`;
    svg += `<text x="16" y="${(padT + H - padB) / 2}" text-anchor="middle" font-size="${fsLbl}" font-weight="700" fill="#000000" transform="rotate(-90 16 ${(padT + H - padB) / 2})">${esc(yTitle)}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" class="sc-svg sc-tc-svg" role="img" aria-label="${esc(tr('Growth and time-course curve'))}">${svg}</svg>`;
  }
  function renderTimeCourseWidget(t, p, opts) {
    const rawCfg = timeCourseOf(t);
    if (!rawCfg) return null;
    const cfg = Object.assign({}, rawCfg);
    /* Keep Result controls & per-timepoint table 100% synced with any edits made on the Figures page */
    const savedD = activeFigurePanelD(p);
    if (savedD) {
      if (Number.isInteger(savedD.splitGroup) && savedD.splitGroup >= -1 && savedD.splitGroup < t.cols.length) cfg.group = savedD.splitGroup;
      if (['ci95', 'sd', 'iqr', 'none'].includes(savedD.errorBar)) cfg.errorBar = savedD.errorBar;
      if (typeof savedD.showIndiv === 'boolean') cfg.showIndiv = savedD.showIndiv;
    }
    const an = timeCourseAnalyse(t, cfg);
    if (!an) return null;
    const compact = !!(opts && opts.compact);
    const onUpdate = opts && opts.onUpdate;
    const cs = columns(t), colSet = new Set(an.cols);
    const grps = cs.filter(c => !colSet.has(c.j) && groupLike(c));
    const apply = patch => {
      const s = st();
      const next = Object.assign({}, cfg, patch);
      if (s) {
        s.cols = next.cols.slice();
        s.splitGroup = next.group;
        s.errorBar = next.errorBar;
        s.showIndiv = !!next.showIndiv;
        s.timeCourse = true;
      }
      if (t) {
        X().ensure(t);
        t.meta.labels = t.meta.labels || { sheet: { layout: 'wide', paired: true, differs: 'when', together: false }, cols: t.cols.map(() => ({ role: 'none' })) };
        t.meta.labels.sheet = Object.assign({}, t.meta.labels.sheet, { timeCourse: next });
        if (A() && A().changed) A().changed();
      }
      syncFigurePanelPatch(p, t, d => {
        d.graph = 'timecourse';
        d.splitGroup = next.group;
        d.errorBar = next.errorBar;
        d.showIndiv = !!next.showIndiv;
      }, false);
      if (onUpdate) onUpdate(next);
    };
    const mkSel = (lbl, val, items, fn) => el('label', { class: 'sc-ctl' }, el('span', { text: lbl }), (() => {
      const x = el('select', { onchange: e => fn(e.currentTarget.value) }, items.map(([v, txt]) => el('option', { value: String(v), text: txt })));
      x.value = String(val);
      return x;
    })());
    const POST_STUDY_RE = /^(status|outcome|fate|died|dead|survival|censor|event|dropout|excluded|reason)$/i;
    const controls = el('div', { class: 'sc-bar' },
      grps.length ? mkSel(tr('Split by'), an.group, [[-1, tr('All together')], ...grps.map(c => [c.j, POST_STUDY_RE.test(String(c.name || '').trim()) ? `${c.name} (${tr('post-study, exploratory')})` : c.name])], v => apply({ group: Number(v) })) : null,
      mkSel(tr('Error bars'), an.errorBar, [['ci95', tr('Mean & 95% CI')], ['sd', tr('Mean & SD')], ['iqr', tr('Median & IQR')], ['none', tr('None')]], v => apply({ errorBar: v })),
      el('label', { class: 'sc-chk' }, el('input', { type: 'checkbox', checked: an.showIndiv, onchange: e => apply({ showIndiv: e.currentTarget.checked }) }), el('span', { text: tr('Individual lines') })));
    /* Draw the exact publication-quality figure shared with Figures, Report, Print and Word */
    const unified = !compact ? drawFigurePage(p, t) : null;
    let figBox;
    if (unified) {
      const figCap = Array.isArray(unified.drawn.caption) && unified.drawn.caption.length
        ? el('figcaption', { class: 'sc-figcap' }, ...renderCaptionRuns(unified.drawn.caption))
        : null;
      figBox = el('figure', { class: 'sc-figbox' }, el('div', { class: 'svgbox', svg: unified.drawn.svg }), figCap);
    } else {
      figBox = el('div', { class: 'sc-figbox' });
      figBox.innerHTML = timeCourseDrawSvg(an, { compact });
    }

    const ebNote = an.errorBar === 'iqr' ? tr('Median [Q1, Q3]') : an.errorBar === 'sd' ? tr('Mean \u00b1 SD') : tr('Mean \u00b1 95% CI');
    const xLbl = an.xLabel || tr('Timepoint');
    const xLow = xLbl.toLowerCase();
    const headCells = [el('th', { text: xLbl })];
    for (const s of an.series) {
      headCells.push(el('th', { title: s.name + ' (' + ebNote + ')' }, el('span', { class: 'sc-dot', style: { backgroundColor: s.colour } }), s.name));
    }
    if (an.grouped && an.series.length === 2) {
      headCells.push(el('th', { text: tr('Diff (95% CI)') }), el('th', { text: tr('P (Holm)') }));
    } else if (an.grouped && an.series.length >= 3) {
      headCells.push(el('th', { text: tr('P (Holm)') }));
    }
    const bodyRows = an.perTime.map(pt => {
      const cells = [el('td', { text: pt.label })];
      let testableGroups = 0;
      for (const s of an.series) {
        const q = s.points[pt.ci];
        if (!q || !q.n) { cells.push(el('td', { text: '-' })); continue; }
        if (q.n >= 2) testableGroups++;
        const txt = q.n < 2
          ? `${fmtNum(q.mean, 3)} (${tr('CI unavailable')}, n = ${q.n})`
          : an.errorBar === 'iqr'
            ? `${fmtNum(q.median, 3)} [${fmtNum(q.q1, 3)}, ${fmtNum(q.q3, 3)}] (${q.n})`
            : an.errorBar === 'sd'
              ? `${fmtNum(q.mean, 3)} \u00b1 ${fmtNum(q.sd, 2)} (${q.n})`
              : `${fmtNum(q.mean, 3)} \u00b1 ${fmtNum(q.ciHalf, 2)} (${q.n})`;
        cells.push(el('td', { text: txt }));
      }
      if (an.grouped && an.series.length === 2) {
        const dTxt = testableGroups >= 2 && Number.isFinite(pt.diff) ? `${fmtNum(pt.diff, 3)} (${fmtNum(pt.ciLo, 2)}, ${fmtNum(pt.ciHi, 2)})` : tr('Untestable');
        cells.push(el('td', { text: dTxt }), el('td', { text: testableGroups >= 2 && Number.isFinite(pt.pAdj) ? fmtP(pt.pAdj) : tr('Untestable') }));
      } else if (an.grouped && an.series.length >= 3) {
        const sub = Array.isArray(pt.excluded) && pt.excluded.length && Number.isFinite(pt.pAdj)
          ? ' (' + tr('{a} only; {x} excluded from test', { a: pt.tested.join(tr(' vs ')), x: pt.excluded.map(e => tr('{g} (n = {n})', { g: e.name, n: e.n })).join(', ') }) + ')' : '';
        cells.push(el('td', { text: testableGroups >= 2 && Number.isFinite(pt.pAdj) ? fmtP(pt.pAdj) + sub : tr('Untestable') }));
      }
      return el('tr', {}, ...cells);
    });
    const tblTitle = an.grouped
      ? tr('Table 2. Group comparison at each {x}', { x: xLow })
      : tr('Table 2. Summary at each {x} (all available readings)', { x: xLow });
    const noteLines = [tr('Each group column shows {eb}, with the number of readings at that {x} in brackets.', { eb: ebNote, x: xLow })];
    if (an.completeRows < an.activeRows) {
      const reasons = [];
      if (an.diedRows > 0) reasons.push(tr('{n} died/dropped out', { n: an.diedRows }));
      if (an.earlyRows > 0) reasons.push(tr('{n} finished early or had blank later readings', { n: an.earlyRows }));
      const whyTxt = reasons.length ? ' (' + reasons.join('; ') + ')' : '';
      noteLines.push(tr('{c} of {tot} rows have readings at every {x}{why}. The curve and table use all available readings at each {x}.', { c: an.completeRows, tot: an.activeRows, x: xLow, why: whyTxt }));
    }
    if (an.grouped) {
      noteLines.push(an.series.length === 2
        ? tr('Per-{x} group differences use Welch\u2019s t-test with Holm adjustment across the {k} {xs} (* P < 0.05, ** P < 0.01, *** P < 0.001).', { x: xLow, k: an.categories.length, xs: xLow + 's' })
        : tr('Per-{x} comparisons across groups use Welch\u2019s ANOVA with Holm adjustment across the {k} {xs}.', { x: xLow, k: an.categories.length, xs: xLow + 's' }));
    }
    const statsTable = el('div', { class: 'sc-twrap' },
      el('table', { class: 'rtab sc-tbl' },
        el('caption', { class: 'rtab-cap', text: tblTitle }),
        el('thead', {}, el('tr', {}, ...headCells)),
        el('tbody', {}, ...bodyRows)),
      el('div', { class: 'rtab-note sc-cmp' }, ...noteLines.map(x => el('p', { text: x }))));
    return el('div', { class: 'sc-widget' }, controls, figBox, statsTable);
  }

  /* Add consistent table titles & plain-English legends on Result tables, and promote wide pairwise tables out of the cramped left column */
  function polishResultTables(host, an0, isTc) {
    const pg = host.querySelector('.pg.res');
    const rcols = host.querySelector('.rcols');
    const rtext = host.querySelector('.rcols > .rtext');
    if (!pg || !rtext) return;
    const oldWide = pg.querySelector('.res-wide');
    if (oldWide) oldWide.remove();
    const tables = [...rtext.querySelectorAll('table.rtab')];
    const xLbl = an0 && an0.xLabel ? an0.xLabel : '';
    const xLow = xLbl ? xLbl.toLowerCase() : '';
    let tNum = 1;
    const promoted = [];
    for (const tbl of tables) {
      const ths = [...tbl.querySelectorAll('thead th')].map(th => String(th.textContent || '').trim());
      const h0 = ths[0] || '';
      const isPairwise = /^Pair$/i.test(h0) || ths.some(h => /^Hedges|^Difference|^Ratio|^P\s*\(Holm\)/i.test(h));
      const isSummary = !isPairwise && ths.some(h => /^Mean|^Median|^Geometric mean/i.test(h));
      if (isTc && isSummary && /^Condition$/i.test(h0) && xLbl) {
        const firstTh = tbl.querySelector('thead th');
        if (firstTh) firstTh.textContent = xLbl;
      }
      if (!tbl.querySelector('caption')) {
        let capText = '';
        let noteText = '';
        if (isSummary) {
          capText = isTc && xLow
            ? tr('Table {n}. Summary by {x} (complete rows)', { n: tNum++, x: xLow })
            : tr('Table {n}. Group summary', { n: tNum++ });
          const hasSd = ths.some(h => /^SD\b/i.test(h));
          const hasMed = ths.some(h => /^Median/i.test(h));
          noteText = isTc && an0 && an0.completeRows < an0.activeRows
            ? tr('{stat} across the {c} complete rows with readings at every {x} (used in the overall repeated-measures test). See Table 2 for all available readings at each {x}.', { stat: hasMed ? tr('Median and interquartile range') : hasSd ? tr('Mean and standard deviation (SD)') : tr('Group estimates'), c: an0.completeRows, x: xLow })
            : hasMed
              ? tr('Median and interquartile range (25th to 75th percentile) for each group.')
              : hasSd
                ? tr('Mean and standard deviation (SD) for each group.')
                : tr('Summary statistics for each group.');
        } else if (isPairwise) {
          const wideNum = isTc ? 3 : tNum++;
          capText = isTc && xLow
            ? tr('Table {n}. Pairwise comparisons between {xs}', { n: wideNum, xs: xLow + 's' })
            : tr('Table {n}. Pairwise comparisons', { n: wideNum });
          const hasRatio = ths.some(h => /^Ratio/i.test(h));
          const hasGz = ths.some(h => /Hedges/i.test(h));
          noteText = hasRatio
            ? tr('Ratio (95% CI) compares each pair on the log scale; P (Holm) is adjusted for multiple comparisons.')
            : hasGz
              ? tr('Difference (95% CI) is the paired mean difference; Hedges\u2019 gz is the standardised effect size based on the SD of paired differences; P (Holm) is adjusted for all pairs.')
              : tr('Estimated difference (95% CI) for each pair; P (Holm) is adjusted for multiple comparisons.');
        }
        if (capText) tbl.prepend(el('caption', { class: 'rtab-cap', text: capText }));
        if (noteText && !(tbl.nextElementSibling && tbl.nextElementSibling.classList && tbl.nextElementSibling.classList.contains('rtab-note'))) {
          tbl.insertAdjacentElement('afterend', el('p', { class: 'rtab-note', text: noteText }));
        }
      }
      /* Promote secondary pairwise tables (4+ columns, or 2nd+ table in .rtext) out into full-width .res-wide below .rcols so estimates never bunch up! */
      if (isPairwise && tables.length >= 2 && ths.length >= 3) {
        const noteEl = tbl.nextElementSibling && tbl.nextElementSibling.classList && tbl.nextElementSibling.classList.contains('rtab-note') ? tbl.nextElementSibling : null;
        promoted.push({ tbl, noteEl });
      }
    }
    if (promoted.length && rcols && rcols.parentNode) {
      const wide = el('section', { class: 'res-wide', 'aria-label': tr('Pairwise comparisons') });
      for (const item of promoted) {
        const wrap = el('div', { class: 'res-wide-card' });
        wrap.appendChild(item.tbl);
        if (item.noteEl) wrap.appendChild(item.noteEl);
        wide.appendChild(wrap);
      }
      rcols.insertAdjacentElement('afterend', wide);
    }
  }

  /* Enhance the Result page in place (zero edits to result.js or families/correlation.js!) */
  function enhanceResult(host, p, t, goView) {
    if (!host || !p) return;
    /* 1. Calm exploratory note if 2+ unsealed analyses exist on the same dataset */
    const oldExp = host.querySelector('.exp-multi-note');
    if (oldExp) oldExp.remove();
    const nSaved = Array.isArray(p.analyses) ? p.analyses.length : 0;
    if (nSaved >= 2 && !(p.plan && p.plan.sealed)) {
      const pg = host.querySelector('.pg.res');
      if (pg) {
        const noteBar = el('div', { class: 'exp-multi-note', role: 'note' },
          el('b', { text: tr('Exploratory analysis:') + ' ' }),
          el('span', { text: tr('You have {n} analyses on this dataset without a sealed plan. Treat extra comparisons as exploratory and report them separately from pre-planned tests.', { n: nSaved }) }));
        const h2 = pg.querySelector('h2, h1');
        if (h2 && h2.parentNode) h2.parentNode.insertBefore(noteBar, h2.nextSibling);
        else pg.prepend(noteBar);
      }
    }
    /* 2. Upgrade scatter / correlation / regression OR multi-timepoint growth Result screen (zero edits to result.js!) */
    const tid = (p.result && p.result.primary && p.result.primary.test) || (st() && st().test) || '';
    const old = host.querySelector('.sc-res-panel');
    if (old) old.remove();
    const tcCfg = t && (TIMECOURSE_TESTS.has(tid) || (t.meta && t.meta.labels && t.meta.labels.sheet && t.meta.labels.sheet.timeCourse)) ? timeCourseOf(t) : null;
    const isTc = !!(tcCfg && tcCfg.cols && tcCfg.cols.length >= 3);
    if (!SCATTER_TESTS.has(tid) && !isTc) {
      /* For ANY standard test: if the user edited the figure on the Figures page, draw that EXACT edited figure on Result too! */
      if (t && p.figures && p.figures.edited === true && p.figures.page) {
        const unified = drawFigurePage(p, t);
        const firstFig = host.querySelector('.rfig');
        if (unified && firstFig) {
          const box = firstFig.querySelector('.svgbox');
          if (box) box.innerHTML = unified.drawn.svg;
          const cap = firstFig.querySelector('figcaption');
          if (cap && Array.isArray(unified.drawn.caption) && unified.drawn.caption.length) {
            cap.replaceChildren(...renderCaptionRuns(unified.drawn.caption));
          }
        }
      }
      polishResultTables(host, null, false);
      return;
    }
    if (!t) return;
    const refreshRes = async () => {
      const s = st();
      if (s && s.test) {
        await go(p, t, s, false, true);
      } else {
        if (root.TallyShell && root.TallyShell.flush) root.TallyShell.flush();
        P().save();
      }
      if (root.TallyResult && root.TallyResult.render) root.TallyResult.render(host, { project: p, A: A(), go: goView, save: () => P().save() });
      enhanceResult(host, p, A().table(), goView);
    };
    const widget = isTc
      ? renderTimeCourseWidget(t, p, { compact: false, onUpdate: refreshRes })
      : renderScatterWidget(t, p, { compact: false, onUpdate: refreshRes });
    if (!widget) { polishResultTables(host, null, false); return; }
    const heading = isTc ? tr('Growth / time-course curve and per-timepoint comparison') : tr('Trend lines and group comparison');
    const editBtn = el('button', { type: 'button', class: 'btn primary sc-editfig', onclick: () => goView && goView('figures') }, ic('fig'), el('span', { text: tr('Edit figure') }));
    /* Plain-English Growth-by-Group & bulleted Partial eta-squared explainer on Result screen for time-course analyses */
    const oldTcSum = host.querySelector('.tc-plain-sum');
    if (oldTcSum) oldTcSum.remove();
    let an0 = null;
    if (isTc) {
      const cfg0 = Object.assign({}, tcCfg);
      const sd0 = activeFigurePanelD(p);
      if (sd0) {
        if (Number.isInteger(sd0.splitGroup) && sd0.splitGroup >= -1 && sd0.splitGroup < t.cols.length) cfg0.group = sd0.splitGroup;
        if (['ci95', 'sd', 'iqr', 'none'].includes(sd0.errorBar)) cfg0.errorBar = sd0.errorBar;
      }
      an0 = timeCourseAnalyse(t, cfg0);
      const rMain = host.querySelector('.rcols > :first-child') || host.querySelector('.pg.res');
      if (an0 && rMain) {
        const sigDays = an0.grouped ? an0.perTime.filter(pt => Number.isFinite(pt.pAdj) && pt.pAdj < 0.05) : [];
        const xWord = (an0.xLabel || tr('Timepoint')).toLowerCase();
        const gArr = an0.series.map(s => s.name);
        const grpNames = gArr.length <= 2 ? gArr.join(' and ') : gArr.slice(0, -1).join(', ') + ', and ' + gArr[gArr.length - 1];
        const diffLine = an0.grouped
          ? (sigDays.length
              ? tr('{y} differed between {g} on {days} (Holm-adjusted P < 0.05; see Table 2 on the right).', { y: an0.yWord, g: grpNames, days: sigDays.map(d => d.label).join(', ') })
                + (sigDays.some(d => Array.isArray(d.excluded) && d.excluded.length) ? ' ' + tr('On {days} only {a} could be tested; {x} had fewer than 2 readings.', { days: sigDays.filter(d => d.excluded && d.excluded.length).map(d => d.label).join(', '), a: [...new Set(sigDays.filter(d => d.excluded && d.excluded.length).flatMap(d => d.tested))].join(tr(' and ')), x: [...new Set(sigDays.flatMap(d => (d.excluded || []).map(e => e.name)))].join(tr(' and ')) }) : '')
              : tr('{y} did not differ significantly between {g} at any individual {x} after Holm adjustment.', { y: an0.yWord, g: grpNames, x: xWord }))
          : tr('{y} was tracked across {k} {xs} ({a} to {b}).', { y: an0.yWord, k: an0.categories.length, xs: xWord + 's', a: an0.categories[0], b: an0.categories[an0.categories.length - 1] });
        const sumCard = el('div', { class: 'tc-plain-sum', role: 'note' },
          el('p', { class: 'tc-sum-main', text: diffLine }),
          el('p', { class: 'tc-sum-eta-hd', text: tr('Note on effect size: Partial \u03b7\u00b2 is the share of variation in {y} explained by {x}.', { y: an0.yWord.toLowerCase(), x: xWord }) }),
          el('ul', { class: 'tc-sum-eta-list' },
            el('li', { text: tr('0 = none') }),
            el('li', { text: tr('0.14+ = large') }),
            el('li', { text: tr('Close to 1 = strong, consistent change over {x}s', { x: xWord }) })));
        const firstP = rMain.querySelector('p');
        /* Replace generic placeholder words ("Measurement", "conditions") in the overall repeated-measures sentence when real names are known */
        if (firstP) {
          for (const node of [...firstP.childNodes]) {
            if (node.nodeType === 3 && node.nodeValue) {
              let txt = node.nodeValue;
              if (an0.yWord && an0.yWord !== 'Measurement') txt = txt.replace(/^Measurement\b/, an0.yWord);
              if (xWord && xWord !== 'timepoint' && xWord !== 'condition') txt = txt.replace(/\bconditions\b/g, xWord + 's');
              node.nodeValue = txt;
            }
          }
          firstP.parentNode.insertBefore(sumCard, firstP);
        } else {
          rMain.prepend(sumCard);
        }
      }
    }
    const panel = el('section', { class: 'sc-res-panel', 'aria-label': heading },
      el('div', { class: 'sc-res-hd' },
        el('h3', { text: heading }),
        editBtn),
      widget);
    const allRfigs = [...host.querySelectorAll('.rfig')];
    if (allRfigs.length) {
      for (const rf of allRfigs) rf.hidden = true;
      const firstRf = allRfigs[0];
      const hostBox = firstRf.closest('.rfigs') || firstRf.parentNode;
      if (hostBox && hostBox.classList && hostBox.classList.contains('rfigs')) {
        hostBox.hidden = true;
        hostBox.parentNode.insertBefore(panel, hostBox);
      } else {
        firstRf.parentNode.insertBefore(panel, firstRf);
      }
    } else {
      const target = host.querySelector('.resgrid') || host.querySelector('.pg.res') || host;
      const firstH = target.querySelector('h1, h2');
      if (firstH && firstH.parentNode === target) target.insertBefore(panel, firstH.nextSibling);
      else target.prepend(panel);
    }
    polishResultTables(host, an0, isTc);
  }

  /* ---- the pane ---- */
  const seg = (items, cur, set, label) => el('div', { class: 'qp-seg', role: 'group', 'aria-label': label }, items.map(([v, text]) => el('button', { type: 'button', 'aria-pressed': String(v === cur), onclick: () => { if (v !== cur) set(v); } , text })));
  function strip(t, s) {
    const cs = columns(t);
    const allNums = cs.filter(c => c.info.kind === 'numbers'), nonIdNums = allNums.filter(c => !idLike(t, c));
    const nums = nonIdNums.length ? nonIdNums : allNums;
    const all = cs.filter(c => c.info.kind === 'text'), texts = all.filter(groupLike).concat(all.filter(c => !groupLike(c)));   /* the likely group first in the Group list */
    const again = () => { const p = P().project(); if (p) go(p, A().table(), s, false, true); };
    const k = kindOf(s.test);
    const measureOpts = k === 'table' ? tableMeasures(t, cs, s.group) : nums;
    const canLong = texts.length > 0 && measureOpts.length > 0, canPair = s.layout === 'wide' && s.cols.length >= 2;
    const name = j => (t.cols[j] && String(t.cols[j].name || '').trim()) || X().letter(j);
    if (SCATTER_TESTS.has(s.test) && nums.length >= 2) {
      const xj = Array.isArray(s.cols) && s.cols.length >= 2 ? s.cols[0] : nums[0].j;
      const yj = Array.isArray(s.cols) && s.cols.length >= 2 ? s.cols[1] : nums[1].j;
      const gj = Number.isInteger(s.splitGroup) && s.splitGroup >= 0 && s.splitGroup < t.cols.length ? s.splitGroup : -1;
      const sel = (label, val, opts, set) => el('label', { class: 'qp-sel' }, el('span', { text: label }), (() => { const x = el('select', { onchange: e => set(Number(e.currentTarget.value)) }, opts.map(([v, lbl]) => el('option', { value: String(v), text: lbl }))); x.value = String(val); return x; })());
      return el('div', { class: 'qp-strip qp-scat-strip' },
        sel(tr('X axis'), xj, nums.map(c => [c.j, name(c.j)]), v => { s.cols = [v, v === yj ? xj : yj]; again(); }),
        el('button', { type: 'button', class: 'btn qp-swap-btn', title: tr('Exchange X and Y axes'), onclick: () => { s.cols = [yj, xj]; again(); }, text: tr('Swap X \u2194 Y') }),
        sel(tr('Y axis'), yj, nums.map(c => [c.j, name(c.j)]), v => { s.cols = [v === xj ? yj : xj, v]; again(); }),
        texts.length ? sel(tr('Split by'), gj, [[-1, tr('All together')], ...texts.filter(groupLike).map(c => [c.j, name(c.j)])], v => { s.splitGroup = v; again(); }) : null);
    }
    const parts = [];
    if (k !== 'variables') parts.push(seg([['wide', tr('Columns are groups')], ['long', tr('Group and measurement columns')]], s.layout, v => {
      if (v === 'long' && !canLong) { s.reason = tr('A group column needs text, such as the name of each group, beside a measurement or outcome column.'); return draw(); }
      s.layout = v; if (v === 'long') { s.group = texts[0].j; s.measure = (k === 'table' ? tableMeasures(t, cs, s.group) : nums)[0].j; s.paired = false; if (s.from && PAIR[s.from] === s.test) s.test = s.from; else if (UNPAIR[s.test]) s.test = UNPAIR[s.test]; s.from = null; } again(); }, tr('How the sheet is laid out')));
    if (s.layout === 'wide') {
      parts.push(el('div', { class: 'qp-cols', role: 'group', 'aria-label': tr('Columns used') }, nums.map(c => el('button', { type: 'button', class: 'qp-chip', 'aria-pressed': String(s.cols.includes(c.j)), title: name(c.j),
        onclick: () => { const on = s.cols.includes(c.j); if (on && s.cols.length <= 1) return; s.cols = on ? s.cols.filter(j => j !== c.j) : s.cols.concat(c.j).sort((a, b) => a - b); again(); } }, el('span', { text: name(c.j) })))));
    } else {
      const sel = (label, val, opts, set) => el('label', { class: 'qp-sel' }, el('span', { text: label }), (() => { const x = el('select', { onchange: e => set(Number(e.currentTarget.value)) }, opts.map(c => el('option', { value: String(c.j), text: name(c.j) }))); x.value = String(val); return x; })());
      parts.push(el('div', { class: 'qp-cols' }, sel(tr('Group'), s.group, texts, v => { s.group = v; if (k === 'table' && s.measure === v) { const tms = tableMeasures(t, cs, v); if (tms.length) s.measure = tms[0].j; } again(); }), sel(k === 'table' ? tr('Outcome') : tr('Measurement'), s.measure, measureOpts, v => { s.measure = v; again(); })));
    }
    if (k && k !== 'variables' && k !== 'table' && k !== 'one') parts.push(seg([['ind', tr('Independent')], ['pair', tr('Paired')]], s.paired ? 'pair' : 'ind', v => {
      if (v === 'pair' && !canPair) { s.reason = tr('A paired test reads one column for each condition, each row one unit.'); return draw(); }
      s.paired = v === 'pair';
      if (s.paired) { const sw = PAIR[s.test]; s.from = sw && NO_PAIRED.has(s.test) ? s.test : null; if (sw) s.test = sw; }
      else { const back = s.from && PAIR[s.from] === s.test ? s.from : UNPAIR[s.test]; s.from = null; if (back) s.test = back; }
      again(); }, tr('Independent or paired')));
    return el('div', { class: 'qp-strip' }, parts);
  }
  /* Descriptives (descriptives.js): the options, the table by group, Copy, and the figure, filled when the numbers are ready */
  function descNode(p) {
    if (root.TallyDescriptives) return root.TallyDescriptives.pane(p);
    return el('p', { class: 'qp-why', text: tr('Tally could not describe the values.') });
  }
  function note(s) {
    const k = kindOf(s.test);
    if (s.guided || !k || NESTED.has(s.test)) return null;   /* a description tests nothing; a nested test counts the holders, not the rows */
    if (k === 'variables' || k === 'table' || k === 'one') return el('p', { class: 'qp-note', 'data-note': 'independent' }, tr("Assumes each row is an independent unit. Click 'Help me choose' to check shared cages or containers, or study design."));
    return el('p', { class: 'qp-note', 'data-note': 'independent' }, s.paired
      ? tr("Assumes each row is one independent unit measured under every condition. Click 'Help me choose' to check pairing, shared cages or containers, or study design.")
      : tr("Assumes each row is an independent unit. Click 'Help me choose' to check pairing, shared cages or containers, or study design."));
  }
  function draw() {
    if (!pane) return;
    const p = P().project(), t = A().table(), s = st();
    const left = !!(root.TallyPanel && root.TallyPanel.panels && root.TallyPanel.panels().side === 'left');
    const empty = !!(s && !s.test && !s.guide);
    doc.body.classList.toggle('rp-left', left);
    doc.body.classList.toggle('qempty', empty);
    doc.body.classList.toggle('qfold', !empty && !!(s && s.fold));
    if (bar) drawBar();
    if (!p || !t || !s || empty) return put(pane);
    const sideBtn = root.TallyPanel && root.TallyPanel.setSide
      ? el('button', { type: 'button', class: 'qp-side' + (left ? ' to-r' : ''), 'aria-label': tr(left ? 'Move panel to the right' : 'Move panel to the left'), title: tr(left ? 'Move panel to the right' : 'Move panel to the left'),
          onclick: () => { root.TallyPanel.setSide(left ? 'right' : 'left', true); const b = doc.querySelector('#qpane .qp-side'); if (b) b.focus(); } }, ic('dock'))
      : null;
    const foldBtn = el('button', { type: 'button', class: 'qp-fold', 'aria-label': s.fold ? tr('Show the result pane') : tr('Hide the result pane'), title: s.fold ? tr('Show the result pane') : tr('Hide the result pane'),
      onclick: () => { s.fold = !s.fold; draw(); if (root.Grid.fill) root.Grid.fill(); root.Grid.render(true); } }, ic(s.fold ? (left ? 'chevr' : 'chevl') : (left ? 'chevl' : 'chevr')));
    const closeBtn = el('button', { type: 'button', class: 'qp-close', 'aria-label': tr('Close analysis pane'), title: tr('Close analysis pane'),
      onclick: clearAnalysis }, ic('close'));
    if (s.fold) return put(pane, foldBtn);
    if (!hasData(t)) {
      return put(pane, el('div', { class: 'qp-head' }, el('h2', { text: nameOf(s.test) }), sideBtn, foldBtn, closeBtn),
        el('p', { class: 'qp-ready', text: tr('Paste or type your data into the sheet to run this test.') }));
    }
    const B = !own(s.test) && !s.busy && !s.reason ? RS().brief(p) : null;
    const head = el('div', { class: 'qp-head' }, el('h2', { text: nameOf(s.test) }), B && B.info ? B.info : null, sideBtn, foldBtn, closeBtn);
    const body = [];
    /* a test with no paired form, switched to Paired: which test runs in its place, in one line (job stats-g2-s2 lesson a) */
    const isTcActive = !!(TIMECOURSE_TESTS.has(s.test) && s.layout === 'wide' && Array.isArray(s.cols) && s.cols.length >= 3);
    const tcWidget = isTcActive && !s.busy ? renderTimeCourseWidget(t, p, { compact: true, onUpdate: () => go(p, A().table(), s, false, true) }) : null;
    if (s.from && s.paired && !s.guided) body.push(el('p', { class: 'noteline', 'data-swap': '1', role: 'status', text: tr('{a} has no paired form; the {b} is used.', { a: nameOf(s.from), b: lowFirst(nameOf(s.test)) }) }));
    if (s.reason && !tcWidget) body.push(el('p', { class: 'qp-why', role: 'alert', text: s.reason }));
    else if (s.busy) body.push(el('p', { class: 'qp-busy', text: tr('Running…') }));
    else if (/^desc:/.test(s.test)) body.push(descNode(p));
    else if (/^sheet:/.test(s.test) && root.TallySheetChecks) body.push(root.TallySheetChecks.pane(p));
    else if (tcWidget) {
      if (s.reason) body.push(el('p', { class: 'noteline', text: s.reason }));
      body.push(el('div', { class: 'qp-res' }, tcWidget, B && B.stat ? el('p', { class: 'qp-stat', text: B.stat }) : null, B ? B.words : null));
    } else if (B && B.reason) body.push(el('p', { class: 'qp-why', role: 'alert', text: B.reason }));
    else if (B) {
      const scat = SCATTER_TESTS.has(s.test) ? renderScatterWidget(t, p, { compact: true, onUpdate: () => go(p, A().table(), s, false, true) }) : null;
      body.push(el('div', { class: 'qp-res' }, ...B.notes.map(x => el('p', { class: 'noteline', text: x })), B.weaker ? el('p', { class: 'noteline', 'data-weaker': '1', text: B.weaker }) : null,
        scat || B.table,
        scat ? null : (B.effect ? el('p', { class: 'qp-stat', 'data-effect': '1', text: B.effect }) : null),
        scat ? null : (B.stat ? el('p', { class: 'qp-stat', text: B.stat }) : null),
        scat ? null : B.figure,
        B.words, B.meaning));
    }
    const go2 = v => () => A().show(v);
    const expBanner = Array.isArray(p.analyses) && p.analyses.length >= 2 && !(p.plan && p.plan.sealed)
      ? el('p', { class: 'qp-exp-note', role: 'note', text: tr('Exploratory note: {n} analyses saved on this dataset (not sealed in advance). Label extra tests as exploratory.', { n: p.analyses.length }) })
      : null;
    put(pane, head, s.guided || tcWidget || /^sheet:/.test(s.test) ? null : strip(t, s), el('div', { class: 'qp-body' }, ...body), expBanner, s.reason || s.busy ? null : note(s),
      el('div', { class: 'qp-foot' },
        el('button', { type: 'button', class: 'btn', 'data-go': 'result', onclick: go2('result') }, ic('result'), tr('Result')),
        el('button', { type: 'button', class: 'btn', 'data-go': 'figures', onclick: go2('figures') }, ic('fig'), tr('Figures')),
        el('button', { type: 'button', class: 'btn', 'data-go': 'report', onclick: go2('report') }, ic('page'), tr('Report')),
        el('button', { type: 'button', class: 'btn primary', 'data-go': 'add-analysis', title: tr('Keep this analysis and add another test on the same dataset'), onclick: () => newAnalysis('identify') }, ic('plus'), tr('Add analysis'))));
  }

  /* ---- in the page: the bar above the sheet, the pane in the panel's place; the guided panel shows only while asked for ---- */
  function mount() {
    const data = doc.getElementById('data'); if (!data) return false;
    if (bar && bar.parentNode === data) return true;
    bar = el('div', { class: 'tq-bar', role: 'toolbar', 'aria-label': tr('Tests') });
    pane = el('aside', { id: 'qpane', class: 'qp', 'aria-label': tr('Result'), 'aria-live': 'polite' });
    data.prepend(bar); data.append(pane);
    root.addEventListener('resize', () => { if (doc.body.classList.contains('ondata')) fillSheet(); });
    drawBar();
    return true;
  }
  /* the data page is shown (app.js show): the project's own state, drawn again */
  function shown() {
    if (!mount()) return;
    const s = st();
    if (s && !s.guide) accept();
    doc.body.classList.toggle('qguide', !!(s && s.guide));
    drawSampleNote();
    drawBar(); draw();
    /* the sheet fills the room beside the pane with empty columns and rows (the guided panel did this while it was always open) */
    root.requestAnimationFrame(fillSheet);
    const p = P().project(), t = A().table();
    if (s && s.test && p && t && (!p.result || !p.result.ok || s.busy) && !own(s.test)) go(p, t, s);
  }
  root.TallyScatterView = { analyse: scatterAnalyse, drawSvg: scatterDrawSvg, renderWidget: renderScatterWidget, relateOf, lineBandFor };
  root.TallyTimeCourseView = { analyse: timeCourseAnalyse, drawSvg: timeCourseDrawSvg, renderWidget: renderTimeCourseWidget, timeCourseOf };
  root.TallyQuick = { mount, shown, pick, clear: clearAnalysis, confirmClear: confirmClearAnalysis, changed, guide: setGuide, redraw: draw, openChooser, openAnalyseMenu, closeAnalyseMenu, enhanceResult, relateOf, newAnalysis, openAnalysis, removeAnalysis, syncActiveFigures, state: () => Object.assign({}, st()), FAMS };
  if (doc && doc.body && doc.body.classList.contains('ondata')) shown();
})(typeof globalThis !== 'undefined' ? globalThis : this);
