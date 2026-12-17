/* Tally right panel (Oscail Office): the panel beside the datasheet, design key right-panel (pictures RP-1 to RP-13,
   tally/docs/jobs/right-panel-pictures/, released by Daniel on 26 Nov 2026) with the manager's ruling of 26 Nov
   (tally/docs/jobs/right-panel-build/READER.md): the pictures' order and parts; his 24 Nov layout points (smaller
   cells, larger text and left list, one text size per card, a copy-to-other-columns tick); question words only from
   the question engine, never rewritten; no unit question (units are read from the title row).
   "The spreadsheet stays the same. We work from the side panel on the right." (Daniel, 24 Nov)

   What it does
   - The frame: the switch "Label the data" / "Choose test", Undo and Redo of one size.
   - Opening card: "Paste your raw data into the spreadsheet." on an empty sheet; once the sheet holds data, the
     questions, large and high in the panel, with nothing of the panel's own above them (Daniel, 27 Nov 2026).
   - Label the data: the question engine's own screens, one at a time, in the engine's words. The engine and its page
     are qflow.js's (unchanged): while the datasheet is shown, the engine's place in the page (qflow's .pg.qf, with
     #main) sits in the panel, and goes back to the questions page when the datasheet is left. Only the questions in
     ASK are asked here (docs/jobs/right-panel-questions/EXISTING-QUESTIONS.md, without the two unit questions), in
     the engine's order and by the engine's own rules for when a question applies; the plan's own place in the flow
     is kept aside and given back, so the Plan page carries on where it was (the panel's own record, localStorage
     "tally.panel.v1.p.<project id>", an internal name that never changes: the plan's place, the panel's question, the tick).
   - The answers as the `labels` record of the hand-over (docs/jobs/handover-spec/SPEC.md sections 3 and 5), kept with
     the sheet's details (table.meta.labels): the questions about the columns (CQ below; Daniel's own words, as
     corrected by him on 27 Nov 2026) are asked after the engine's. The title row is read first (its unit, its date).
   - "Choose test" hands the plan over and opens the project's Result page, which reads these labels.
   - The left project list can be hidden; the panel's left edge is dragged, or moved with the arrow keys.
   The panel's own words are in WORDS below, one place to change them. Every text from the sheet is written with
   textContent, never as markup; the engine escapes its own.
   A link opens a new datasheet for checks and pictures (fromLink):
   Tally.html#sheet=new&name=<name>&paste=<text>&confirm=no&field=<field pack id>&run=<answers as JSON>&ask=<question id>
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const D = root.TallyData, X = root.TallySheet, { tr, trn } = root.TALLY_T;


  /* every word the panel shows that is not the engine's or a question's (CQ below) */
  const WORDS = {
    label: 'Label the data',                               // W97; panel.json frame.switch
    test: 'Choose test',                                   // W97; panel.json frame.switch
    undo: 'Undo', redo: 'Redo',                            // W6; panel.json frame
    paste: 'Paste your raw data into the spreadsheet.',    // W76; panel.json P0
    copy: 'Copy to other columns',                         // second look, point 8: "copyable to other columns (a tick ...)"; W37
    width: 'Width of the question panel',                  // the name of the edge that is dragged (Daniel, 27 Nov: "we need to be able to adapt the size of it")
    railHide: 'Hide the project list', railShow: 'Show the project list',   // Daniel, 27 Nov: "at the left panel, we need to be able to collapse that down"
    dockLeft: 'Move panel to the left', dockRight: 'Move panel to the right',
    /* the summary of what is already known, above the questions (Daniel, 8 Dec 2026, TASK 1: 'a compact editable summary "Already answered from
       your design / sheet" with a small "Change" link') */
    known: 'Already answered from your design or sheet', change: 'Change', field: 'Field',
    measCols: 'Measurement columns', startCol: 'Start batch column', idCol: 'ID column', holderCol: '{Holder} column', started: 'Date started', kept: 'Where kept', by: 'Measured by',
  };
  /* the engine's questions the panel asks: what the right panel must find out (EXISTING-QUESTIONS.md rows 1 to 26),
     with g_data, the engine's own first question, which picks the tense; without o_unit and o_unitask (Daniel,
     26 Nov: "The units are in the headers"), and without o_together and o_per_holder, which his own question 3
     ("Did any {subject} share a {holder} ...") and the sheet now answer. Three of the list are kept here and are no
     longer shown (REPLACED below; 28 Nov 2026): s_place_done, s_start_done and o_who_done. The title row and his
     questions of FLOW versions 5 and 6 (RQ: C20 to C28) find out the place, the start days and who measured; an answer
     a project already holds to one of the three is still read (known) */
  const ASK = ['g_data', 'o_org', 'o_measures', 'o_kind', 'o_differs', 'o_given', 'o_usual', 'o_cross', 'o_when', 'o_reach',
    's_groupmeas', 's_pool_any', 's_repeat_any', 's_place_done', 's_runs_done', 's_start_done', 's_mday_done', 'o_who_done', 's_amount_done', 's_lot_done',
    'o_length_done', 's_drop', 'o_summary'];
  const SET = new Set(ASK);

  /* ---- what the sheet holds (no page needed) ---- */
  const blank = v => D.cellKind(v) === 'blank';
  /* columns: those with a title or a value; rows: down to the last row that holds a value */
  function extent(t) {
    let cols = 0, rows = 0;
    if (!t) return { cols, rows };
    t.cols.forEach((c, j) => {
      let last = -1;
      for (let r = Math.min(c.cells.length, t.rows) - 1; r >= 0; r--) if (!blank(c.cells[r])) { last = r; break; }
      if (last >= 0 || !X.defaultName(c.name, j)) cols++;
      if (last + 1 > rows) rows = last + 1;
    });
    return { cols, rows };
  }
  /* the card to show: P0 ("Paste your raw data ...") until the sheet holds something; then the questions, with no
     line of the panel's own above them (Daniel, 27 Nov 2026: "Do you need to say that? That's just extra text, and
     they can see the number of columns and rows.") */
  function card(t) {
    if (X.pending(t)) return { id: 'P2', names: X.namesRow(t), head: X.rawRows(t, SHOWN), lines: [] };
    const e = extent(t);
    return e.cols ? { id: 'P1', cols: e.cols, rows: e.rows, lines: [] } : { id: 'P0', lines: [tr(WORDS.paste)] };
  }

  /* ---- new data: the detector suggests, the user confirms (Daniel, 29 Nov 2026) ----
     After a paste into an empty sheet or a file opened, the panel first asks which row holds the column names, the
     detector's choice marked (sheet.js arrive); the lines above that row are left out of the data and kept as text
     above the sheet. A choice rebuilds the sheet from the rows as they came in (sheet.js layout), as often as the
     user likes, with Undo. Until Confirm, no question is asked, nothing is calculated and no test is offered. */
  const SHOWN = 8;   /* the first rows offered for the names */
  const ARRIVE = { text: 'Which row holds the column names?', none: 'None of them', empty: 'Empty row', out: 'Left out', ok: 'Confirm', wait: 'Confirm the column names first.' };
  const preview = r => { const x = r.filter(v => String(v).trim() !== '').map(v => String(v).trim()).join(' | '); return x.length > 80 ? x.slice(0, 79) + '\u2026' : x; };
  function drawArrive(t, c) {
    const { el } = root.UI, at = c.names;
    const choose = k => { if (k === at) return; root.Grid.record(tr('Column names')); X.layout(root.TallyApp.table(), k); root.TallyApp.changed(); root.TallyApp.columnsChanged(); root.Grid.render(true); refresh(); const f = cq.querySelector(`[data-row="${k}"]`); if (f) f.focus(); };
    const opt = (k, words, tag) => el('div', { class: 'ans' + (k === at ? ' on' : ''), role: 'radio', 'aria-checked': String(k === at), tabindex: '0', 'data-row': String(k), onclick: () => choose(k), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(k); } } },
      el('span', { class: 'rp-raw', text: words }), tag ? el('span', { class: 'rp-out', text: tag }) : null);
    const list = c.head.map((r, k) => opt(k, preview(r) || tr(ARRIVE.empty), at >= 0 && k < at ? tr(ARRIVE.out) : ''));
    const ok = el('button', { type: 'button', class: 'btn', 'data-act': 'confirm', text: tr(ARRIVE.ok), onclick: () => {
      const tb = root.TallyApp.table(); X.confirm(tb); say('');   /* not a step of its own: Undo takes the paste back */
      if (root.TallyLabels && X.titled(tb)) root.TallyLabels.start(0);
      root.TallyApp.changed(); root.TallyApp.columnsChanged(); root.Grid.render(true); refresh(); } });
    cq.replaceChildren(el('h1', { tabindex: '-1', text: tr(ARRIVE.text) }), el('div', { class: 'answers', role: 'radiogroup', 'aria-label': tr(ARRIVE.text) }, ...list, opt(-1, tr(ARRIVE.none), '')), el('div', { class: 'row rp-stick' }, el('span', { class: 'grow' }), ok));   /* Confirm stays in view at the panel's foot (panel.css) */
  }

  /* ---- the questions about the columns (no page needed) ----
     Words: Daniel's own (docs/jobs/right-panel-fix/WORDS.md; his picks of 26 Nov as corrected by him on 27 Nov);
     every wording here that is not his is listed for him in docs/jobs/right-panel-fix/WORDS-NOT-HIS.md, and
     tests/right-panel-fix.test.mjs fails when the words change. The answers are written straight into the hand-over's
     labels (table.meta.labels; docs/jobs/handover-spec/SPEC.md sections 3 and 5), which move with their columns and
     rows and are saved and undone with the sheet. A question holds one text size; how to point at the sheet is a
     tip (`tip`), shown in grey at the very bottom of the panel (Daniel, 27 Nov). */
  const TIP_COLS = 'Click a column\'s title. Hold {Ctrl} and click to add more. With the keyboard, move to the column with the arrow keys and press Enter.';
  const TIP_COL = 'Click the column\'s title. With the keyboard, move to the column with the arrow keys and press Enter.';
  const TIP_ROWS = 'Click a row number to choose it, and click it again to take it back. Drag down the row numbers to choose several. With the keyboard, move to the row with the arrow keys and press Enter.';
  const YESNO = [['yes', 'Yes'], ['no', 'No']];
  const CQ = {
    C1: { text: 'Click the column(s) you want to analyse.', tip: TIP_COLS, all: 'All of them', done: 'Done', count: ['{n} column chosen', '{n} columns chosen'] },
    /* the title row says first (the same measurement on other dates): only a clarifying question; else what differs, several answers at once */
    C2: { text: 'What differs between {Column1} and {Column2}?', answers: [['when', 'The date or time'], ['measurements', 'What was measured'], ['given', 'The treatment or group'], ['kind', 'A difference the {subjects} had before the study']], done: 'Done',
      nod: 'Column {B} was collected {gap} after column {A}', more: 'column {B} {gap} after column {A}', plain: 'Columns {list} were collected at different times', and: 'and', ask: 'Is this correct?', yesno: YESNO,
      gaps: { hour: ['{n} hour', '{n} hours'], day: ['{n} day', '{n} days'], week: ['{n} week', '{n} weeks'], month: ['{n} month', '{n} months'] } },
    /* `neutral`: the sentence when no field's words are known ("the ones you measured") */
    C11: { text: 'Did any {subject} share a {holder} with other {subjects}?', neutral: 'Did any of the {subjects} share a {holder}?', tray: 'Did any {subject} share a {holder} or water tray with other {subjects}?', answers: YESNO },
    C4: { text: 'Click the column of {subject} IDs.', neutral: 'Click the column of IDs.', next: 'Next' },   /* one line, no answer button and no tip: a click on a column highlights it, then Next (preview v2, Daniel 5 Dec 2026: "Preview 2 is good to go"; "No column does. Each row is a different plant ... It contradicts itself"; "They can click on it and it will highlight the cell") */
    C12: { text: 'Select all the {subjects} that shared a {holder}.', tip: TIP_ROWS, next: 'Next {holder}', done: 'Done', count: ['{n} {subject} chosen', '{n} {subjects} chosen'], set: '{Holder} {k}: {list}', back: 'Take back',
      column: 'A column says which {holder}', columnText: 'Click on the column that says which {holder}.', columnTip: TIP_COL, row: 'row {n}' },
    /* one short line that says what to do, and no way to leave a cell blank without a reason (Daniel, 5 Dec 2026, design/raw/2026-12-05-daniel-blank-
       cells-too-cluttered-row-number-id-cells-too-wide-...: "They can't leave them. So they have to do that."); the cells as a small table, Cell |
       Value | Reason, with one row (All) that gives every cell the same reason ("you could turn the right panel options for the empty cells into
       table"); "Choose" the reason's prompt ("Just say choose in gray and italics"). "reasons" are the words a typed reason is matched to (said) */
    /* the figure's labels, checked once the data are in (preview v4) (Daniel, 6 Dec 2026: "have the figure on the same menu as the options, down the bottom and the user can see what they type and the options changing as they select it. the title is on the top of the figure this is wrong"; "build v4"; preview: docs/jobs/blank-cells-2026-12-05/preview-v4-figure-labels.html) */
    C18: { text: 'Are the figure\u2019s labels right?', fields: 'In the legend', title: 'Title', x: 'x axis', y: 'y axis', groups: 'Groups', ok: 'Looks right',
      names: { species: 'Species', strain: 'Strain', started: 'Date started', kept: 'Where kept', by: 'Measured by' }, said: { started: 'started {v}', by: 'measured by {v}' },
      defTitle: '{measure} of {subjects} by {given}', defTitleOne: '{measure} of {subjects}', legend: 'Figure 1. {title}{fields}.', dots: 'Each dot is one {subject} (n = {n}).', dotsMixed: 'Each dot is one {subject} ({n}).', bracket: 'Bracket beside the dots: mean and 95% CI.' },
    C13: { text: 'Why are these {k} cells blank?', textOne: 'Why is this cell blank?', cell: 'Cell', value: 'Value', why: 'Reason', all: 'All', choose: 'Choose', next: 'Next',
      reasons: [['died', '{Subject} died'], ['not_measured', 'Not measured'], ['other', 'Other']] },
    C14: { text: 'Is there any value you do not trust? Did any {subject} have any clear disease or damage?', answers: YESNO, kept: '{id}: {why}. Kept in the analysis.', removed: '{id}: {why}. Removed from the analysis.', back: 'Take back' },
    /* a value that is not trusted is flagged and kept; it leaves the analysis only on the user's own "Yes, remove"
       (Daniel, 27 Nov: "you shouldn't be removing values from a study ... without the user absolutely saying, yes, remove this") */
    C15: { text: 'Which {subject} has a value you do not trust?', neutral: 'Which of the {subjects} has a value you do not trust?', tip: TIP_ROWS, count: ['{n} {subject} chosen', '{n} {subjects} chosen'], why: 'What is the reason?', reasons: ['Disease', 'Damage'], whyTip: 'Type the reason: the suggestions show as you type.',
      remove: 'Should {ids} be removed from the analysis?', keep: [['keep', 'No, keep it in the analysis'], ['remove', 'Yes, remove it from the analysis']], keepMany: [['keep', 'No, keep them in the analysis'], ['remove', 'Yes, remove them from the analysis']], next: 'Next', and: 'and', row: 'row {n}' },
    /* the read-back, each sentence on its own line (Daniel, 27 Nov: no "So", no "Now"; "Just break it up") */
    C17: { alone: ['{n} {subject}, in its own {holder}.', '{n} {subjects}, each in its own {holder}.'], aloneTray: ['{n} {subject}, in its own {holder}, not sharing a tray or water.', '{n} {subjects}, each in its own {holder}, none sharing a tray or water.'],
      shared: '{n} {subjects} in {k} {holders}.', plain: ['{n} {subject}.', '{n} {subjects}.'], group: '{k} got {Column} {A}',
      /* nothing was given (observational data, or a column of what the ones measured were, such as sex): "151 with Sex: Female", never "151 got
         Sex Female" (Daniel, 8 Dec 2026) */
      kindGroup: '{k} with {Column}: {A}', sharedGroup: ['{k} {holder} got {Column} {A}', '{k} {holders} got {Column} {A}'],
      roomGroup: ['{k} room got {Column} {A}', '{k} rooms got {Column} {A}'],   /* the room is what is counted (C29): docs/jobs/panel-reads-labels-gaps/WORDS-NOT-HIS.md */
      and: 'and',
      mixedOne: '1 {holder} holds {m} {subjects}, and each of the other {j} {subjects} is in a {holder} of its own.', mixed: '{h} {holders} hold several {subjects}, and each of the other {j} {subjects} is in a {holder} of its own.',
      ask: 'Is this correct?', answers: [['yes', 'Yes'], ['no', 'No, change it']] },
  };
  /* Start day, place and who measured (docs/jobs/question-flow/FLOW.md, question 9b as agreed in versions 5 and 6;
     Daniel's words, docs/jobs/panel-reads-labels/WORDS.md). The title row is read first (titleRow below): what its
     "Date started", "Where kept" and "Measured by" already say is never asked. `eg`: his example, a second line of
     the question in the same text. Words that are not his: docs/jobs/panel-reads-labels/WORDS-NOT-HIS.md. */
  const RQ = {
    C20: { text: 'Did the experiment start on more than one day?', eg: '(for example, not all the {subjects} started on the same day)', answers: YESNO, fill: 'Fill "date started" in the title row.', next: 'Next' },
    C21: { text: 'Were all the {subjects} kept in one room or incubator?', eg: '(for example, all in one climate chamber)', answers: YESNO },
    C22: { text: 'Were they all on one shelving unit?', answers: YESNO },
    C23: { text: 'Were they all on the same shelf?', answers: YESNO },
    C24: { text: 'Were the {holders} placed using a random design, planned before they went on the shelf?', answers: [['random', 'Yes, a random design'], ['none', 'No, no particular order'], ['order', 'In a set order'], ['unknown', 'Not known']] },
    C25: { text: 'Were the {holders} of each group kept together?', answers: YESNO },
    C26: { text: 'Which {subjects} were in each room?', tip: TIP_ROWS, next: 'Next room', done: 'Done', set: 'Room {k}: {list}', back: 'Take back', title: 'Room',
      column: 'A column says which room', columnText: 'Click on the column that says which room.', columnTip: TIP_COL, row: 'row {n}' },
    C27: { text: 'Were the conditions in the rooms the same (temperature, light, humidity)?', answers: [['yes', 'Yes'], ['no', 'No'], ['unknown', 'Not known']] },
    /* Daniel, 28 Nov 2026 (docs/jobs/c30-people/NOTES.md): one question; on "No" the people's initials are typed in a
       box that starts from the title row's "Measured by", and are kept there. The answers keep the ids of the question
       it replaces ("Did more than one person ...?"), so answers already saved still say the same: 'no' is one person,
       'yes' is several */
    C28: { text: 'Did one person take all the measurements from all the {subjects}?', neutral: 'Did one person take all the measurements?', answers: [['no', 'Yes'], ['yes', 'No']], who: 'Who took the measurements?', whoEg: 'List all their initials, for example AB, CD.', next: 'Next' },
    /* only when every room held one group only (review, 28 Nov 2026): was the room itself what was given (the
       incubator's temperature)? Then the room is the unit. The engine's own words of its question on places */
    C29: { text: 'Did {given} need a room of its own, for example a temperature or light setting?', answers: YESNO },
    /* only after "No" to C28 (or two people named in the title row), where the groups are in rows (job
       panel-reads-labels-gaps, 28 Nov 2026): a person who measured one group only cannot be told from that group.
       Not asked when a "Measured by" column on the sheet says who measured which (byColumn). Words:
       docs/jobs/panel-reads-labels-gaps/WORDS-NOT-HIS.md */
    C30: { why: 'Tally asks because if each person measured one group only, the person and the group cannot be told apart.', text: 'Did each person measure the {measure} of the {subjects} in one group only, or in several?',
      textPlain: 'Did each person record the measurements of the {subjects} in one group only, or in several?',
      answers: [['yes', 'Each person measured one group only'], ['some', 'Some people measured one group only, others several'], ['no', 'Each person measured several groups']] },   /* "Some of them": some people were on one group only (science review, 28 Nov) */
  };
  /* C31, only when the question flow said to take something into account (both sexes "Just check it", lines "No, but take ... into account",
     repeats with and without in every repeat) and the sheet has a column of what was given or a kind beside the one compared: is that column
     only taken into account (handover.js: allowed for, not compared)? The flow's own words (questions.json q_line). C32: a score typed as
     words, its words lowest first (handover.js reads each word as its place). Job allow-for, 6 Dec 2026. */
  const AQ = {
    C31: { text: 'Do you want to know whether {Column} makes a difference, or only take it into account?', answers: [['allow', 'Only take it into account'], ['compare', 'Yes, I would like to know']] },
    C32: { text: 'Put the words of {Column} in order, lowest first.', eg: 'Separate them with commas, for example none, mild, severe.', next: 'Next', missing: 'Not in the list yet: {list}' },
  };
  const QS = Object.assign({}, CQ, RQ, AQ);   /* every question of the panel's own, by its id */
  /* "Choose test": why no test is offered (the test chooser reads a row as one individual where the measurements are
     side by side, so it cannot count holders there) */
  const CHOOSE = { none: 'No test is offered.', notAsked: 'The questions about the columns are not all answered yet.', noHolder: 'Some {subjects} shared a {holder}, and no column says which.',
    wideShared: 'The test chooser cannot count {holders} yet when the measurements are in several columns.',
    /* groups and several measurement columns at once (two feeds, three dates): matched columns would pool the groups
       and compare the columns, which is another question; the full analysis is not in the chooser (DECISIONS 5b) */
    wideGroups: 'The test chooser cannot yet compare the groups of {Column} when the measurements are in several columns.' };
  const norm = v => String(v).normalize('NFC').trim().replace(/\s+/g, ' ');
  /* a question as it is asked, with the field's words */
  function ask(id, W) { const q = QS[id], x = W && W.neutral && q.neutral ? q.neutral : id === 'C11' && W && W.tray ? q.tray : q.text; return tr(x, W || {}); }
  /* the sheet's labels, one record per column, made when first needed */
  function labelsOf(t) {
    const m = X.ensure(t); if (!m.labels || !m.labels.sheet || !Array.isArray(m.labels.cols)) m.labels = { sheet: { layout: 'long' }, cols: [] };
    const L = m.labels; while (L.cols.length < t.cols.length) L.cols.push({ role: 'none' }); L.cols.length = t.cols.length;
    return L;
  }
  const withRole = (t, role) => labelsOf(t).cols.map((c, j) => (c.role === role ? j : -1)).filter(j => j >= 0);
  const layout = t => { const L = labelsOf(t); L.sheet.layout = withRole(t, 'measure').length > 1 && L.sheet.differs ? 'wide' : 'long'; if (L.sheet.layout === 'long') { delete L.sheet.differs; delete L.sheet.differsAll; } };
  /* a column gets its role from a click: `add` keeps the other columns of that role (the measurements); a column
     pointed at for something else leaves the set it was in */
  function setRole(t, c, role, add) {
    const L = labelsOf(t); if (!L.cols[c]) return;
    if (!add) for (const o of L.cols) if (o.role === role) L.cols[L.cols.indexOf(o)] = { role: 'none' };
    const u = t.meta.cols[c] ? t.meta.cols[c].unit : '', was = L.cols[c] || {};
    L.cols[c] = role === 'measure' && u ? { role, unit: u } : { role };
    /* the same role again keeps the answers of C31 and C32 (job allow-for, 6 Dec 2026) */
    if (was.role === role && was.compare === 'allow' && (role === 'given' || role === 'kind')) L.cols[c].compare = 'allow';
    if (was.role === role && role === 'measure' && was.sort === 'score' && Array.isArray(was.order)) { L.cols[c].sort = 'score'; L.cols[c].order = was.order.slice(); }
    layout(t);
  }
  /* what differs between the measurement columns: everything the user ticked. The hand-over reads one of them: what
     was measured first (columns of different measurements are never compared), then what was given, then a difference
     from before, then the time (docs/jobs/right-panel-fix/DECISIONS.md) */
  const DIFFERS = ['measurements', 'given', 'kind', 'when'];
  function setDiffers(t, all) {
    const L = labelsOf(t), list = DIFFERS.filter(x => all.includes(x));
    if (list.length) { L.sheet.differs = list[0]; L.sheet.differsAll = all.filter((x, i) => list.includes(x) && all.indexOf(x) === i); } else { delete L.sheet.differs; delete L.sheet.differsAll; }
    layout(t);
  }
  /* The title row says first (Daniel, 27 Nov: "You shouldn't have to ask this question at all. That should be locked
     in from the annotation of that top row"): when every measurement column is the same measurement, in the same
     unit, on its own date or time, the columns differ in time. -> [{ col, when }] in the sheet's order, or null. */
  function overTime(t) {
    const meas = withRole(t, 'measure'); if (meas.length < 2) return null;
    const ps = meas.map(j => X.parts(t, j)), same = v => norm(v).toLowerCase();
    if (!ps.every(p => p.when && p.date && same(p.base) === same(ps[0].base) && p.unit === ps[0].unit && p.when.kind === ps[0].when.kind && Number.isFinite(p.when.n))) return null;
    if (new Set(ps.map(p => p.when.n)).size !== ps.length) return null;
    return meas.map((j, i) => ({ col: j, when: ps[i].when }));
  }
  /* how long after: { unit, n }, whole weeks as weeks; a date without its year that comes earlier is the next year's; null when it cannot be said */
  function gap(a, b) {
    let d = b.n - a.n;
    if (a.kind !== 'date') return d > 0 ? { unit: a.kind, n: d } : null;
    if (d < 0 && !(a.year && b.year)) d += 365;
    return d > 0 ? (d % 7 === 0 ? { unit: 'week', n: d / 7 } : { unit: 'day', n: d }) : null;
  }
  /* the clarifying question: "Column D was collected 2 weeks after column C. Is this correct?" -> its two lines */
  function nodLines(t) {
    const o = overTime(t), F = CQ.C2; if (!o) return null;
    const parts = []; for (let i = 1; i < o.length; i++) { const g = gap(o[i - 1].when, o[i].when); if (!g || !F.gaps[g.unit]) { parts.length = 0; break; } parts.push(tr(i === 1 ? F.nod : F.more, { A: X.letter(o[i - 1].col), B: X.letter(o[i].col), gap: trn(g.n, F.gaps[g.unit][0], F.gaps[g.unit][1]) })); }
    const first = parts.length ? list(parts, ', ' + tr(F.and) + ' ') : tr(F.plain, { list: list(o.map(x => X.letter(x.col)), ' ' + tr(F.and) + ' ') });
    return [first + '.', tr(F.ask)];
  }
  /* a title no other column has (the hand-over refuses two columns of one name): "Cage", or "Cage 2" beside the user's own */
  function unique(t, base) { const taken = new Set(t.cols.map(c => norm(c.name))); let name = base; for (let i = 2; taken.has(norm(name)); i++) name = base + ' ' + i; return name; }
  /* a column added by an answer, after the last column that holds anything; nothing right of it holds a mark */
  function addColumn(t, title, cells, role) {
    const at = t.cols.reduce((k, c, j) => (c.cells.some(v => !blank(v)) || !X.defaultName(c.name, j) ? j + 1 : k), 0), L = labelsOf(t);
    const col = { name: unique(t, title), cells: Array.from({ length: t.rows }, (_, r) => (cells[r] === undefined ? '' : String(cells[r]))) };
    if (at < t.cols.length && X.defaultName(t.cols[at].name, at)) { t.cols[at] = col; t.meta.cols[at] = { what: '', holds: '', unit: '', calc: null }; }
    else { t.cols.splice(at, 0, col); t.meta.cols.splice(at, 0, { what: '', holds: '', unit: '', calc: null }); L.cols.splice(at, 0, { role: 'none' }); }
    L.cols[at] = { role };
    return at;
  }
  /* before the question about sharing is asked again: a column the panel made for it is taken away; the user's own
     column (`own`) stays in the sheet and only loses its label */
  function dropHolders(t) {
    const L = labelsOf(t);
    for (const j of withRole(t, 'holder').reverse()) {
      if (L.cols[j].own) { L.cols[j] = { role: 'none' }; continue; }
      t.cols.splice(j, 1); t.meta.cols.splice(j, 1); L.cols.splice(j, 1);
      const marks = {}; for (const [k, v] of Object.entries(t.meta.marks)) { const [r, c] = k.split(',').map(Number); if (c !== j) marks[r + ',' + (c > j ? c - 1 : c)] = v; } t.meta.marks = marks;
      if (Array.isArray(L.sheet.left)) { L.sheet.left = L.sheet.left.filter(x => x.col !== j).map(x => (x.col > j ? Object.assign({}, x, { col: x.col - 1 }) : x)); if (!L.sheet.left.length) delete L.sheet.left; }
    }
    delete L.sheet.together;
  }
  /* his question 5: each selected set shared one holder; every other row is in a holder of its own. The holder is
     written as a column the user can see and correct, titled with the field's word, and is the unit's column. */
  function makeHolders(t, sets, word) {
    dropHolders(t);
    const rows = extent(t).rows, cells = new Array(rows).fill(''); let k = 0;
    for (const s of sets) { const rs = s.filter(r => Number.isInteger(r) && r >= 0 && r < rows && cells[r] === ''); if (rs.length < 2) continue; k++; for (const r of rs) cells[r] = String(k); }
    if (!k) return -1;
    for (let r = 0; r < rows; r++) if (cells[r] === '' && t.cols.some(c => !blank(c.cells[r]))) cells[r] = String(++k);
    const at = addColumn(t, word ? word[0].toUpperCase() + word.slice(1) : tr('Column {n}', { n: t.cols.length + 1 }), cells, 'holder');
    labelsOf(t).sheet.together = true;
    return at;
  }
  /* the user's own column says which holder each one was in (the larvae sheet has its Cage column) */
  function ownHolder(t, c) {
    const L = labelsOf(t); if (!L.cols[c] || !t.cols[c].cells.some(v => !blank(v))) return false;
    /* the column itself is kept in hand: taking a made holder column away moves the columns right of it */
    const col = t.cols[c]; dropHolders(t); c = t.cols.indexOf(col); if (c < 0) return false;
    L.cols[c] = { role: 'holder', own: true }; L.sheet.together = true; layout(t);
    return true;
  }
  /* the empty cells of the measurement columns, in the rows that hold data; `open`: only those without a reason yet (skipping cells already marked out/died on the sheet) */
  function blankCells(t, open) {
    const rows = extent(t).rows, out = [], L = labelsOf(t);
    const leftWhole = open ? new Set((L.sheet.left || []).filter(x => x.col === undefined || x.col === null).map(x => x.row)) : null;
    const leftCell = open ? new Set((L.sheet.left || []).filter(x => x.col !== undefined && x.col !== null).map(x => x.row + ',' + x.col)) : null;
    for (const j of withRole(t, 'measure').concat(withRole(t, 'seenalive'), withRole(t, 'founddead'))) for (let r = 0; r < rows; r++) {
      if (!blank(t.cols[j].cells[r])) continue;
      if (open) {
        if ((L.cols[j].blanks || []).some(x => x.row === r)) continue;
        const mk = X && X.mark ? X.mark(t, r, j) : null;
        if (mk && (mk.kind === 'out' || mk.kind === 'died')) continue;
        if (leftWhole.has(r) || leftCell.has(r + ',' + j)) continue;
      }
      out.push([r, j]);
    }
    return out;
  }
  /* the reason typed for empty cells, as the hand-over's code: died, not measured, or other with the words typed */
  function whyOf(text, W) {
    const v = norm(text).toLowerCase(), F = CQ.C13.reasons, said = k => norm(tr(F.find(x => x[0] === k)[1], W || {})).toLowerCase();
    if (v === said('died') || /^(died|dead|death)$/.test(v)) return 'died';
    if (v === said('not_measured')) return 'not_measured';
    return 'other';
  }
  function setBlankWhy(t, cells, text, W) {
    const L = labelsOf(t), why = whyOf(text, W), words = norm(text).slice(0, 300);
    for (const [r, j] of cells) { if (!L.cols[j] || L.cols[j].role !== 'measure' || !blank(t.cols[j].cells[r])) continue; L.cols[j].blanks = (L.cols[j].blanks || []).filter(x => x.row !== r).concat([{ row: r, why, text: words }]).sort((a, b) => a.row - b.row); delete L.cols[j].blankWhy; }
  }
  /* rows not trusted: flagged and kept in the analysis, or, only when `remove` is the user's own answer, left out of
     it; the row and its reason stay in the record either way */
  function unflag(t, rows) {
    const S = labelsOf(t).sheet, not = x => !(x.col === undefined && rows.includes(x.row));
    for (const k of ['left', 'flagged']) if (Array.isArray(S[k])) { S[k] = S[k].filter(not); if (!S[k].length) delete S[k]; }
  }
  function flag(t, rows, text, remove) {
    const S = labelsOf(t).sheet, words = norm(text).slice(0, 300), n = extent(t).rows, rs = [...new Set(rows)].filter(r => Number.isInteger(r) && r >= 0 && r < n).sort((a, b) => a - b);
    unflag(t, rs);
    if (remove === true) S.left = (S.left || []).concat(rs.map(r => ({ row: r, why: 'left_out', text: words })));
    else S.flagged = (S.flagged || []).concat(rs.map(r => ({ row: r, text: words }))).sort((a, b) => a.row - b.row);
  }
  /* Questions the title row already answers are not asked (job trial-panel, 28 Nov 2026; docs/jobs/trial-panel/CUTS.md).
     What the title row's "This column holds" says of a column: 'id', 'group', 'measure', 'date', 'other', or ''. */
  const holdsOf = (t, c) => { const i = t.meta && t.meta.cols[c] && t.meta.cols[c].info; return i && typeof i.holds === 'string' ? i.holds : ''; };
  /* the one column the title row says holds `what` (and that holds something, and is not labelled as anything else
     by an answer), or -1: none, or more than one, and the question is asked */
  function titled(t, what, role) {
    const L = labelsOf(t), rows = extent(t).rows, js = [];
    t.cols.forEach((c, j) => { if (holdsOf(t, j) === what && c.cells.slice(0, rows).some(v => !blank(v))) js.push(j); });
    return js.length === 1 && L.cols[js[0]] && ['none', role].includes(L.cols[js[0]].role) ? js[0] : -1;
  }
  /* which of the engine's questions the title row answers, and with what: "What is it called?" (o_given) by the title
     of the one column labelled as the group; the sort of number (o_kind) by "The sort of number" of the first
     measurement column. Whether anything was given (o_differs) is never read from a label: a group can be a strain
     or a sex, which nobody gave. -> { id: answer } */
  function titleAnswers(t) {
    const o = {}; if (!t || !t.meta) return o;
    const g = titled(t, 'group', 'given'); if (g >= 0) { const name = norm(X.parts(t, g).base || t.cols[g].name).slice(0, 80); if (name) o.o_given = name; }
    const m = withRole(t, 'measure')[0], sort = m === undefined ? '' : X.labelValue(t, m, 'sort'); if (['number', 'count', 'score', 'yesno', 'category', 'time'].includes(sort)) o.o_kind = { id: sort };
    return o;
  }
  /* The column that says what each one was given. It is not asked for ("Select the column that shows the different
     feeds" is not Daniel's question, 27 Nov): it comes from the title row and the answers. In order: a column the
     title row's own field says holds the groups; the column titled with the user's own answer to the engine's "What
     is it called?"; else the only column left that is not a measurement, the ID or the holder and whose values are
     words that repeat (a column of numbers left over is never taken for the groups).
     The read-back names the column and its groups, and the user agrees or not. -> the column, or -1. */
  function findGiven(t, facts) {
    const L = labelsOf(t), rows = extent(t).rows, A = (facts && facts.answers) || {}, bare = v => norm(v).replace(/\s*\([^()]*\)$/, '').toLowerCase();
    const who = byColumn(t), free = L.cols.map((c, j) => (c.role === 'none' && j !== who && t.cols[j].cells.slice(0, rows).some(v => !blank(v)) ? j : -1)).filter(j => j >= 0);   /* who measured is never the groups */
    const mine = titled(t, 'group', 'given'); if (mine >= 0 && free.includes(mine)) return mine;
    const old = free.find(j => t.meta.cols[j] && t.meta.cols[j].holds === 'Group'); if (old !== undefined) return old;
    const said = typeof A.o_given === 'string' ? bare(A.o_given) : '', named = said ? free.filter(j => bare(t.cols[j].name) === said) : [];
    if (named.length === 1) return named[0];
    const rep = free.filter(j => { const raw = t.cols[j].cells.slice(0, rows).filter(v => !blank(v)), vs = raw.map(norm); return new Set(vs).size < vs.length && raw.some(v => D.cellKind(v) === 'text'); });
    return rep.length === 1 ? rep[0] : -1;
  }
  /* what the engine's answers add to the labels: where the thing given reached, readings, the sort of number.
     Kept together and no answer on where it reached: unknown, which the hand-over takes as the holder being the unit. */
  function engineInto(t, facts) {
    const L = labelsOf(t), A = (facts && facts.answers) || {}, id = k => (A[k] && typeof A[k] === 'object' ? A[k].id : undefined);
    const reach = id('o_reach');
    if (L.sheet.together === true) L.sheet.reached = reach === 'shared' ? 'holder' : reach === 'each' ? 'each' : 'unknown'; else delete L.sheet.reached;
    const rep = id('s_repeat_any'); if (rep === 'yes') L.sheet.readings = 'several'; else if (rep === 'no') L.sheet.readings = 'one'; else delete L.sheet.readings;
    const meas = withRole(t, 'measure'), sort = id('o_kind'), on = sort ? (facts && facts.copy ? meas : meas.slice(0, 1)) : [];
    for (const j of meas) { if (on.includes(j)) L.cols[j].sort = sort; else delete L.cols[j].sort; }
    /* the group column, once the measurements and the ID column are settled (`groups`: the questions that point at
       columns are answered) and unless the measurement columns are themselves the groups */
    if (facts && facts.ans) {
      const c = conductOf(t, facts.ans, facts); if (c) L.sheet.conduct = c; else delete L.sheet.conduct;
      if (c && c.given === 'room') L.sheet.reached = 'above';   /* the room's own condition was what was given: the room is the unit */
    }
    /* measured more than once (o_when): the column of the times, in a sheet of one row per reading, is the date, never the
       groups ("Day 3", "Day 6" repeat as words do; walk P8, job mixed-route 29 Nov 2026) */
    if (facts && facts.groups && meas.length && L.sheet.layout !== 'wide' && !withRole(t, 'date').length && OVER_TIME.includes(id('o_when'))) { const d = findTimes(t); if (d >= 0) L.cols[d] = { role: 'date' }; }
    if (facts && facts.groups && meas.length && !withRole(t, 'given').length && !(L.sheet.differsAll || [L.sheet.differs]).includes('given')) { const g = findGiven(t, facts); if (g >= 0) L.cols[g] = { role: 'given' }; }
    return L;
  }
  /* the answers to "How often will you measure" that mean more than one reading of each (the question engine's own list) */
  const OVER_TIME = ['startend', 'daily', 'weekly', 'logged', 'set'];
  /* the column of the times: the one the title row says holds the date, else the one column left whose title names a
     time (Day, Week, Time, Date, Hour, Month, Visit) and whose values repeat; -1 when none or more than one */
  const TIME_NAME = /^(day|days|date|dates|time|times|week|weeks|hour|hours|month|months|visit|visits|occasion|occasions|time ?point)$/i;
  function findTimes(t) {
    const L = labelsOf(t), rows = extent(t).rows, who = byColumn(t), bare = v => norm(v).replace(/\s*\([^()]*\)$/, '');
    const free = L.cols.map((c, j) => (c.role === 'none' && j !== who && t.cols[j].cells.slice(0, rows).some(v => !blank(v)) ? j : -1)).filter(j => j >= 0);
    const mine = titled(t, 'date', 'date'); if (mine >= 0 && free.includes(mine)) return mine;
    const named = free.filter(j => { const vs = t.cols[j].cells.slice(0, rows).filter(v => !blank(v)).map(norm); return TIME_NAME.test(bare(X.parts(t, j).base || t.cols[j].name)) && new Set(vs).size < vs.length; });
    return named.length === 1 ? named[0] : -1;
  }
  /* what the read-back says (his question 10): the subjects, what they shared, and how many units got each thing.
     The same reading of the labels as the hand-over's (handover.js unitOf): rows left out are not counted; what is
     counted (`k`, and each group's count) is the room when what was given was the room's own condition (C29), the
     holder when they were kept together and the thing given reached the whole holder, else the subject (its ID, or
     its row); a row with no holder (or room) written where that is counted is not counted (the hand-over leaves it
     out as `no_holder`), and is never one more holder. `open`: they shared, and no column says which holder, so
     nothing can be said of holders until the question is answered again. `level` ('bigger': the room; 'one': each
     one inside shared holders), `holders` (how many holders they shared) and `unitRole` ('start': each start was a
     full repeat, so the start is counted, never called a room) are given only where the unit is not the one `shared`
     alone says. */
  /* how many in each holder, when the holders are what is counted: some holding several and others one is said in
     the read-back (J6 point 109, Daniel's trial of 3 Dec 2026: 151 picked as one container, the other 168 each made a
     container of their own, read back only as "319 silkworms in 169 containers"). Said when at least half the holders hold one,
     though they were said to share. Kept beside the read-back, not in it. */
  const SIZES = new WeakMap();
  function readback(t) {
    const L = labelsOf(t), S = L.sheet, rows = extent(t).rows, col = r => withRole(t, r)[0], idc = col('id'), hc = col('holder'), gc = col('given'), ac = col('above'), sc = S.startRepeat === true ? col('start') : undefined;
    const out = new Set((S.left || []).filter(x => x.col === undefined).map(x => x.row)), live = [];
    /* as the hand-over: a holder column counts unless the user said they did not share (no answer yet: it counts) */
    const val = (j, r) => norm(t.cols[j].cells[r] ?? ''), shared = S.together !== false && hc !== undefined, open = S.together === true && hc === undefined;
    /* each start a full repeat (labels of an older project): the start is the unit, before anything else */
    const level = sc !== undefined ? 'bigger' : S.reached === 'above' && ac !== undefined && (shared || S.together === false) ? 'bigger' : shared && S.reached === 'each' ? 'one' : shared ? 'holder' : 'one';
    const uc = sc !== undefined ? sc : level === 'bigger' ? ac : level === 'holder' ? hc : undefined;
    let noHolder = 0;
    /* a row with no group written is left out by the hand-over (no_group): not counted here either */
    for (let r = 0; r < rows; r++) if (!out.has(r) && t.cols.some(c => !blank(c.cells[r])) && !(gc !== undefined && !val(gc, r))) { if (uc !== undefined && !val(uc, r)) noHolder++; else live.push(r); }
    const subj = r => (idc !== undefined && val(idc, r) ? 'i' + val(idc, r) : 'r' + r), unit = r => (uc !== undefined ? (gc !== undefined ? val(gc, r) + '\u0000' : '') + val(uc, r) : subj(r));
    const groups = []; if (gc !== undefined) for (const r of live) { const g = val(gc, r); let o = groups.find(x => x.name === g); if (!o) groups.push(o = { name: g, units: new Set() }); o.units.add(unit(r)); }
    const b = { n: new Set(live.map(subj)).size, k: new Set(live.map(unit)).size, shared, open, noHolder, column: gc !== undefined ? t.cols[gc].name : '', groups: groups.map(g => ({ name: g.name, count: g.units.size })) };
    if (level === 'bigger' || (shared && level === 'one')) { b.level = level; if (sc !== undefined) b.unitRole = 'start'; if (shared) b.holders = new Set(live.filter(r => val(hc, r)).map(r => (gc !== undefined ? val(gc, r) + '\u0000' : '') + val(hc, r))).size; }
    if (shared && level === 'holder') { const size = new Map(); for (const r of live) { const u = unit(r); size.set(u, (size.get(u) || 0) + 1); } const z = [...size.values()]; SIZES.set(b, { ones: z.filter(x => x === 1).length, many: z.filter(x => x > 1) }); }
    return b;
  }
  const list = (parts, and) => (parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + (and.trim() === and ? ' ' + and + ' ' : and) + parts[parts.length - 1]);
  const pick = (pair, n) => (Array.isArray(pair) ? pair[n === 1 ? 0 : 1] : pair);
  /* the read-back as its lines: what they are and shared, who got what, the question. The second line counts what
     the analysis counts: rooms, holders, or each one */
  function readbackLines(t, W) {
    const b = readback(t), F = CQ.C17, v = Object.assign({}, W, { n: b.n, k: b.holders === undefined ? b.k : b.holders });
    /* observational data where nobody was asked about housing: the count alone, never "each in its own container" (8 Dec 2026) */
    const first = b.open || (W && W.observed && !b.shared) ? pick(F.plain, b.n) : b.shared ? F.shared : pick(W && W.tray ? F.aloneTray : F.alone, b.n);
    const kind = !!(W && W.observed) || (() => { const gc = withRole(t, 'given')[0], kc = withRole(t, 'kind')[0]; return gc === undefined && kc !== undefined; })();
    const got = g => (kind && !b.shared ? F.kindGroup : b.level === 'bigger' && b.unitRole === 'start' ? F.group : b.level === 'bigger' ? pick(F.roomGroup, g.count) : b.shared && b.level !== 'one' ? pick(F.sharedGroup, g.count) : F.group);
    const groups = list(b.groups.map(g => tr(got(g), (nm => Object.assign({}, W, { k: g.count, Column: nm ? '' : b.column, A: nm || g.name }))(root.TallyNames && b.column ? root.TallyNames.renamed(t, t.cols.findIndex(c => c.name === b.column), g.name) : '')).replace(/\s{2,}/g, ' ')), tr(F.and));
    const z = SIZES.get(b), mixed = z && z.many.length >= 1 && z.ones >= 2 && 2 * z.ones >= z.ones + z.many.length ? tr(z.many.length === 1 ? F.mixedOne : F.mixed, Object.assign({}, W, { m: z.many[0], h: z.many.length, j: z.ones })) : '';
    return [tr(first, v)].concat(mixed ? [mixed] : [], groups ? [groups + '.'] : [], [tr(F.ask)]);
  }
  const readbackText = (t, W) => readbackLines(t, W).join(' ');
  /* ---- what the title row already says (design title-row-b: the label answers of each column, sheet.js) ----
     Each different answer of "Date started", "Where kept" and "Measured by" over the columns in use, with the columns
     that hold it; the people of "Measured by" one by one ("Anna and Ben", "Anna, Ben": two). Read as text, never run. */
  const PEOPLE = /\s*(?:,|;|\/|&|\+|\band\b)\s*/i;
  function titleRow(t) {
    const cols = X.usedCols(t), seen = k => { const m = new Map(); for (const c of cols) { const v = norm(X.labelValue(t, c, k)); if (!v) continue; const key = v.toLowerCase(); if (!m.has(key)) m.set(key, { value: v, cols: [] }); m.get(key).cols.push(c); } return [...m.values()]; };
    const started = seen('started'), kept = seen('kept'), by = seen('by'), people = new Map();
    for (const b of by) for (const one of b.value.split(PEOPLE).map(norm).filter(Boolean)) if (!people.has(one.toLowerCase())) people.set(one.toLowerCase(), one);
    return { started, kept, by, people: [...people.values()] };
  }
  /* the people typed in the box of "Who took the measurements?": initials with commas between, full stops taken
     away ("A.B., cd" : AB, cd), each person once. Read as text, never run. */
  const stops = v => norm(String(v).replace(/\./g, ''));
  function peopleOf(text) {
    const m = new Map(); for (const one of String(text == null ? '' : text).slice(0, 300).split(PEOPLE).map(stops).filter(Boolean)) if (!m.has(one.toLowerCase())) m.set(one.toLowerCase(), one);
    return [...m.values()];
  }
  /* The list is kept in the title row's "Measured by", where the user sees and corrects it. -> the columns that take
     the whole list: a measurement column that names nobody, and any column that names someone who is not on the list
     (a name the user took out of the box). A column whose own names are all on the list keeps them: "AB" over one
     column still says AB measured that column. */
  function peopleCols(t, who) {
    const has = new Set(who.map(v => v.toLowerCase())), meas = withRole(t, 'measure');
    return [...new Set(meas.concat(X.usedCols(t)))].filter(c => { const own = peopleOf(X.labelValue(t, c, 'by')); return own.length ? !own.every(v => has.has(v.toLowerCase())) : meas.includes(c); }).sort((a, b) => a - b);
  }
  function setPeople(t, who) { const cols = who.length > 1 ? peopleCols(t, who) : []; for (const c of cols) X.setLabel(t, c, 'by', who.join(', ')); return cols; }
  /* a column of the sheet that says who measured each one: titled as the title row's own field, "Measured by" (in the
     words shown, or in English), labelled as nothing else, and holding something. -> the column, or -1 */
  function byColumn(t) {
    const L = labelsOf(t), rows = extent(t).rows, bare = v => norm(v).replace(/\s*\([^()]*\)$/, '').toLowerCase(), want = [bare(tr('Measured by')), 'measured by'];
    return L.cols.findIndex((c, j) => c.role === 'none' && want.includes(bare(t.cols[j].name)) && t.cols[j].cells.slice(0, rows).some(v => !blank(v)));
  }
  /* What is settled before the panel asks (so the question is skipped): by the title row first, else by the engine's
     own earlier answers of a project begun before these questions ("All started on one day", "There was only one
     {place}", "Me"). One "Where kept" over the sheet: one room or incubator (the shelves are still asked); several:
     the title row says which column was kept where (`where`), and whether those are rooms or shelves is still asked. */
  /* [what known() says, the design question, the panel question it settles, design answer -> value] ("own" and "Not decided" settle nothing) */
  const DESIGN_FACTS = [
    ['start', 's_start', 'C20', { same: 'one', several: 'several' }],
    /* the whole experiment run more than once, one run after another: the runs started on different days (Daniel's four-persona test, 9 Dec 2026, item 1) */
    ['start', 's_runs', 'C20', { more: 'several' }],
    ['start', 's_runs_done', 'C20', { both: 'several', split: 'several' }],
    ['rooms', 's_place', 'C21', { one: 'one', more: 'several' }],
    ['measurers', 'o_who', 'C28', { me: 'one', other: 'one', part: 'several', all: 'several' }],
  ];
  /* "Will the {subjects} live alone or together?" (o_together) answered in the design settles C11: 'no' alone, 'yes' together; '' not said */
  function togetherFrom(facts) {
    const A = (facts && facts.answers) || {}, v = A.o_together && typeof A.o_together === 'object' ? A.o_together.id : undefined;
    if (((facts && facts.reask) || []).includes('C11')) return '';
    return v === 'alone' ? 'no' : v === 'together' ? 'yes' : '';
  }
  function known(t, facts) {
    const T = titleRow(t), A = (facts && facts.answers) || {}, id = k => (A[k] && typeof A[k] === 'object' ? A[k].id : undefined), o = {};
    if (T.started.length) o.start = T.started.length > 1 ? 'several' : 'one'; else if (id('s_start_done') === 'one') o.start = 'one'; else if (['yes', 'no'].includes(id('s_start_done'))) o.start = 'several';
    if (T.kept.length === 1) o.rooms = 'one'; else if (id('s_place_done') === 'one') o.rooms = 'one'; else if (!T.kept.length && ['yes', 'no'].includes(id('s_place_done'))) o.rooms = 'several';
    if (T.kept.length > 1) o.where = true;
    const bc = byColumn(t), named = bc < 0 ? 0 : new Set(t.cols[bc].cells.slice(0, extent(t).rows).map(v => norm(v).toLowerCase()).filter(Boolean)).size;
    /* one name in the title row says one person measured only when every measurement column carries it: a name over
       one column of several leaves the others open, so the question is asked and its box starts from that name */
    const meas = withRole(t, 'measure'), whole = meas.length > 0 && meas.every(c => peopleOf(X.labelValue(t, c, 'by')).length > 0);
    if (T.people.length > 1 || named > 1) o.measurers = 'several'; else if (named || (T.people.length && whole)) o.measurers = 'one'; else if (['me', 'other'].includes(id('o_who_done'))) o.measurers = 'one'; else if (['part', 'all'].includes(id('o_who_done'))) o.measurers = 'several';
    if (bc >= 0) o.who = true;   /* the sheet says who measured which */
    /* then the answers of Experimental Design (the plan's own questions, in the future tense): never asked again in the panel
       (Daniel, 8 Dec 2026, TASK 1); "Change" in the summary (`reask`) asks the panel's question again and the design's answer
       is then not read. `from`: where each was read, for the summary */
    const re = new Set((facts && facts.reask) || []), from = {};
    for (const k of ['start', 'rooms', 'measurers']) if (o[k]) from[k] = 'title';
    for (const [k, q, ask2, map] of DESIGN_FACTS) { const v = map[id(q)]; if (!o[k] && v && !re.has(ask2)) { o[k] = v; from[k] = q; } }
    Object.defineProperty(o, 'from', { value: from, enumerable: false });
    return o;
  }
  /* is anything compared between groups? Start day and place matter to the analysis only then (anything that makes
     some more alike than others; FLOW version 4, fact register F43, F44); who measured also where columns are compared */
  function compares(t, facts) {
    const L = labelsOf(t), A = (facts && facts.answers) || {}, all = L.sheet.differsAll || [L.sheet.differs];
    return !!(A.o_differs && A.o_differs.id === 'yes') || withRole(t, 'given').length > 0 || withRole(t, 'kind').length > 0 || all.includes('given') || all.includes('kind');
  }
  /* the rooms marked on the sheet, room by room: written as a column the user can see and correct (the hand-over's
     "shared above the holder"); the rows not marked are the last room. The user's own column (`own`) is never taken away. */
  function dropRooms(t) {
    const L = labelsOf(t);
    for (const c of withRole(t, 'above').reverse()) {
      if (L.cols[c].own) { L.cols[c] = { role: 'none' }; continue; }
      t.cols.splice(c, 1); t.meta.cols.splice(c, 1); L.cols.splice(c, 1);
      const marks = {}; for (const [k, v] of Object.entries(t.meta.marks)) { const [r, x] = k.split(',').map(Number); if (x !== c) marks[r + ',' + (x > c ? x - 1 : x)] = v; } t.meta.marks = marks;
      if (Array.isArray(L.sheet.left)) { L.sheet.left = L.sheet.left.filter(x => x.col !== c).map(x => (x.col > c ? Object.assign({}, x, { col: x.col - 1 }) : x)); if (!L.sheet.left.length) delete L.sheet.left; }
    }
  }
  function makeRooms(t, sets) {
    dropRooms(t);
    const rows = extent(t).rows, cells = new Array(rows).fill(''); let k = 0;
    for (const s of sets) { const rs = s.filter(r => Number.isInteger(r) && r >= 0 && r < rows && cells[r] === ''); if (!rs.length) continue; k++; for (const r of rs) cells[r] = String(k); }
    if (!k) return -1;
    let rest = false; for (let r = 0; r < rows; r++) if (cells[r] === '' && t.cols.some(c => !blank(c.cells[r]))) { if (!rest) { rest = true; k++; } cells[r] = String(k); }
    if (k < 2) return -1;   /* one room only is not "more than one room" */
    return addColumn(t, tr(RQ.C26.title), cells, 'above');
  }
  function ownRoom(t, c) {
    const L = labelsOf(t); if (!L.cols[c] || !['none', 'above'].includes(L.cols[c].role) || !t.cols[c].cells.some(v => !blank(v))) return false;   /* never a column that is the ID, the groups, a measurement or the holder */
    const col = t.cols[c]; dropRooms(t); c = t.cols.indexOf(col); if (c < 0) return false;   /* as ownHolder: by the column itself */
    L.cols[c] = { role: 'above', own: true }; layout(t);
    return true;
  }
  /* Do the rooms on the sheet each hold one group only? -> 'all' (every room, and more than one room), 'some', 'none',
     or '' when no column says the room or the group. Rows left out are not read. */
  function roomsByGroup(t, facts) {
    const L = labelsOf(t), a = withRole(t, 'above')[0], g0 = withRole(t, 'given')[0], g = g0 !== undefined ? g0 : findGiven(t, facts); if (a === undefined || g === undefined || g < 0) return '';
    const out = new Set((L.sheet.left || []).filter(x => x.col === undefined).map(x => x.row)), seen = new Map(), rows = extent(t).rows;
    for (let r = 0; r < rows; r++) { if (out.has(r)) continue; const room = norm(t.cols[a].cells[r] ?? ''), grp = norm(t.cols[g].cells[r] ?? ''); if (!room || !grp) continue; if (!seen.has(room)) seen.set(room, new Set()); seen.get(room).add(grp); }
    const one = [...seen.values()].filter(x => x.size < 2).length;
    return !seen.size ? '' : one === seen.size && seen.size > 1 ? 'all' : one ? 'some' : 'none';
  }
  /* does the title row give each compared column its own answer of field k (its own measurer, its own date started)?
     The compared columns: the measurement columns side by side, unless they are different measurements. */
  function perColumn(t, k) {
    const L = labelsOf(t), meas = withRole(t, 'measure'); if (L.sheet.layout !== 'wide' || L.sheet.differs === 'measurements' || meas.length < 2) return false;
    const vs = meas.map(c => norm(X.labelValue(t, c, k)).toLowerCase());
    return vs.every(Boolean) && new Set(vs).size === vs.length;
  }
  /* are groups compared that sit in rows (a column says the group of each row, or the engine's answer says they got
     different things)? Never where the hand-over reads the columns side by side as the groups: its own test of a
     wide sheet (handover.js locate, `wide`; tests/panel-reads-labels-gaps.test.mjs G2.9 holds the two together), and
     never only because the columns themselves differ in what was given */
  function rowGroups(t, facts) {
    const S = labelsOf(t).sheet, A = (facts && facts.answers) || {};
    if (S.layout === 'wide' && (S.differs === undefined || S.differs === 'given' || S.differs === 'kind')) return false;
    return !!(A.o_differs && A.o_differs.id === 'yes') || withRole(t, 'given').length > 0 || withRole(t, 'kind').length > 0;
  }
  /* does the title row name one person for each measurement column? Then each person measured a whole column, every
     group of the rows in it, and who measured which group is not open */
  function wholeColumns(t) {
    const meas = withRole(t, 'measure');
    return meas.length > 0 && meas.every(c => norm(X.labelValue(t, c, 'by')).split(PEOPLE).map(norm).filter(Boolean).length === 1);
  }
  /* is the question "Did each person measure ... one group only?" (C30) the one to settle it? Several people, groups
     in rows, no "Measured by" column on the sheet, and the title row does not already say that each person measured
     whole columns (so each compared column with its own person, the older warning, is never asked about again) */
  const whoAsked = (t, K, facts) => K.measurers === 'several' && !K.who && rowGroups(t, facts) && !perColumn(t, 'by') && !wholeColumns(t);
  /* the sheet's "Measured by" column against its group column, as roomsByGroup: did each person measure one group
     only? -> 'all' (every person, more than one person, and not all on the same group), 'some' (some people were on
     one group only, and the people's groups differ), 'none', or '' when no column says who or the group. Rows left
     out and rows with no name are not read: a group nobody is named for is never taken as someone's. */
  function whoByGroup(t, facts) {
    const L = labelsOf(t), a = byColumn(t), g0 = withRole(t, 'given')[0], g1 = g0 !== undefined ? g0 : withRole(t, 'kind')[0], g = g1 !== undefined ? g1 : findGiven(t, facts); if (a < 0 || g === undefined || g < 0) return '';
    const out = new Set((L.sheet.left || []).filter(x => x.col === undefined).map(x => x.row)), seen = new Map(), rows = extent(t).rows;
    for (let r = 0; r < rows; r++) { if (out.has(r)) continue; const who = norm(t.cols[a].cells[r] ?? '').toLowerCase(), grp = norm(t.cols[g].cells[r] ?? ''); if (!who || !grp) continue; if (!seen.has(who)) seen.set(who, new Set()); seen.get(who).add(grp); }
    const one = [...seen.values()].filter(x => x.size < 2).length, differ = new Set([...seen.values()].flatMap(x => [...x])).size > 1;
    return !seen.size ? '' : !differ ? 'none' : one === seen.size && seen.size > 1 ? 'all' : one ? 'some' : 'none';
  }
  /* What the answers and the title row say of how the study was run, for the hand-over (labels.sheet.conduct): only
     what is known. start, rooms, unit (shelving unit), shelf, measurers: 'one' or 'several'; placed: 'random', 'none',
     'order', 'unknown'; together (each group's holders kept together): true or false; conditions (of the rooms):
     'same', 'differ', 'unknown'; given: 'room' when what was given was the room's own condition (the room is then the
     unit); whoPerColumn, startPerColumn: true when each compared column has its own measurer, its own date started
     (the comparison cannot be told from the person, or the day); whoPerGroup: where the groups are in rows, true
     when each person measured one group only and 'some' when some people did (the sheet's "Measured by" column says
     so, else the answer to C30). Nothing known: no record. */
  function conductOf(t, ans, facts) {
    const K = known(t, facts), a = ans || {}, o = {}, yn = (v, y, n) => (v === 'yes' ? y : v === 'no' ? n : undefined), put = (k, v) => { if (v !== undefined) o[k] = v; };
    put('start', K.start || yn(a.C20, 'several', 'one'));
    put('rooms', K.rooms || yn(a.C21, 'one', 'several'));
    if (o.rooms === 'one') {
      put('unit', yn(a.C22, 'one', 'several')); if (o.unit === 'one') put('shelf', yn(a.C23, 'one', 'several'));
      if (['random', 'none', 'order', 'unknown'].includes(a.C24)) o.placed = a.C24;
      if (o.placed === 'none' || o.placed === 'order') put('together', yn(a.C25, true, false));
    } else if (o.rooms === 'several') {
      put('conditions', { yes: 'same', no: 'differ', unknown: 'unknown' }[a.C27]);
      if (a.C29 === 'yes' && roomsByGroup(t, facts) === 'all') o.given = 'room';
    }
    put('measurers', K.measurers || yn(a.C28, 'several', 'one'));
    if (o.measurers === 'several' && perColumn(t, 'by')) o.whoPerColumn = true;
    else if (o.measurers === 'several' && rowGroups(t, facts)) {
      const w = K.who ? whoByGroup(t, facts) : wholeColumns(t) ? '' : { yes: 'all', some: 'some' }[a.C30];
      if (w === 'all') o.whoPerGroup = true; else if (w === 'some') o.whoPerGroup = 'some';
    }
    if (o.start === 'several' && perColumn(t, 'started')) o.startPerColumn = true;
    return Object.keys(o).length ? o : null;
  }
  /* the engine's questions that are not asked in the panel any more: his questions of FLOW version 5 and the title
     row find out the start days, the places and who measured (C20 to C28) */
  const REPLACED = ['s_place_done', 's_start_done', 'o_who_done'];
  /* the questions to ask for this sheet, in order: each is asked only when it has something to settle. His order:
     start day, place, who measured (FLOW question 9, only what the title row left open), 3 did any share, 4 the ID
     column, 5 select those that shared. */
  /* C31: the columns of what was given or a kind beside the one compared, when the flow said to take something into account; [] when not */
  function allowCols(t, facts) {
    const A = (facts && facts.answers) || {}, id = k => (A[k] && typeof A[k] === 'object' ? A[k].id : A[k]);
    const asked = (id('q_sex') === 'allow' && id('o_sex') === 'both') || id('q_line') === 'allow' || id('s_runs') === 'both' || id('s_runs_done') === 'both';
    if (!asked || labelsOf(t).sheet.layout === 'wide') return [];
    const L = labelsOf(t), js = L.cols.map((c, j) => ((c.role === 'given' || c.role === 'kind') ? j : -1)).filter(j => j >= 0);
    const main = js.find(j => L.cols[j].compare !== 'allow' && titled(t, 'group', 'given') === j);
    const first = main !== undefined ? main : js.find(j => L.cols[j].role === 'given' && L.cols[j].compare !== 'allow');
    if (!js.length) return [];   /* the column compared is not known yet */
    /* and a column with no label yet whose few values repeat (Sex: F, M; Batch: 1, 2, 3), never who measured: what may be taken into account */
    const rows = extent(t).rows, who = byColumn(t);
    const few = L.cols.map((c, j) => {
      if (c.role !== 'none' || j === who) return -1;
      const vs = t.cols[j].cells.slice(0, rows).filter(v => !blank(v)).map(v => norm(v).toLowerCase()), k = new Set(vs).size;
      return vs.length >= 4 && k >= 2 && k <= Math.min(10, vs.length / 2) ? j : -1;
    }).filter(j => j >= 0);
    return js.filter(j => j !== (first !== undefined ? first : js[0])).concat(few);
  }
  /* C32: a measurement column read as a score whose values are words; -> { j, words: in the order they first come } */
  function scoreWords(t) {
    const L = labelsOf(t), out = [];
    for (const j of withRole(t, 'measure')) {
      if (L.cols[j].sort !== 'score') continue;
      const seen = new Map();
      for (const v of t.cols[j].cells) { if (blank(v)) continue; const w = String(v).trim().replace(/\s+/g, ' '); if (!seen.has(w.toLowerCase())) seen.set(w.toLowerCase(), w); }
      const ws = [...seen.values()];
      if (ws.length >= 2 && ws.some(w => Number.isNaN(Number(w.replace(',', '.'))))) out.push({ j, words: ws });
    }
    return out;
  }
  const orderHas = (L, x) => Array.isArray(L.cols[x.j].order) && x.words.every(w => L.cols[x.j].order.some(o => o.toLowerCase() === w.toLowerCase()));
  /* ---- what the sheet clearly gives, filled in before the panel asks (Daniel, 8 Dec 2026, TASK 1: "pre-fill and skip what the sheet
     clearly gives"). Only where there is one reading: otherwise the question is asked as before. Each fill is kept in the panel's
     record (`auto`), so its question is left out of the walk and listed in the summary with a "Change" that asks it again. ---- */
  const isNumCol = (t, j, rows) => { const v = t.cols[j].cells.slice(0, rows).filter(x => !blank(x)); return v.length >= 2 && v.every(x => D.cellKind(x) === 'number'); };
  const repeatsWords = (t, j, rows) => { const v = t.cols[j].cells.slice(0, rows).filter(x => !blank(x)).map(norm); return v.length >= 2 && new Set(v).size < v.length && v.some(x => D.cellKind(x) === 'text'); };
  const bareTitle = (t, j) => norm(X.parts(t, j).base || t.cols[j].name).replace(/\s*\([^()]*\)$/, '').toLowerCase();
  const FACTOR_TITLE = /(^|[\s_-])(group|groups|treatment|condition|dose|doses|day|days|week|weeks|time|times|hour|hours|visit|age|sex|replicate|rep|batch|block|run|plate|cage|pot)$/i;
  /* a code or a time written as numbers: titled so (Batch, Day, Group), or whole numbers with at most 10 different values, each used at least twice
     on average (1, 2; 0, 7, 14); a measurement in decimals that repeats (20.5, 21.0 ...) is not */
  const factorLike = (t, j, rows) => FACTOR_TITLE.test(bareTitle(t, j)) || (() => { const v = t.cols[j].cells.slice(0, rows).filter(x => !blank(x)).map(norm), k = new Set(v).size; return k <= 10 && k * 2 <= v.length && v.every(x => /^[-+]?\d+$/.test(x)); })();
  /* the start batch: the design said the subjects started on several days (or the plan allows for the start day), and one column is titled
     so (Batch, Start, Start day, Block, Cohort, Run) with 2 to 10 values that repeat: that column is the start, allowed for, never compared */
  const START_TITLE = /^(batch|batches|start|start day|start days|start date|start batch|block|blocks|cohort|run|runs)$/i;
  function clearStart(t, facts) {
    const A = (facts && facts.answers) || {}, said = (A.s_start && A.s_start.id === 'several') || (A.s_start_done && ['yes', 'no'].includes(A.s_start_done.id)) || (A.q_allow && Array.isArray(A.q_allow.ids) && A.q_allow.ids.includes('start'))
      || (A.s_runs && A.s_runs.id === 'more') || (A.s_runs_done && ['both', 'split'].includes(A.s_runs_done.id));
    if (!said) return -1;
    const L = labelsOf(t), rows = extent(t).rows;
    const js = t.cols.map((c, j) => j).filter(j => (L.cols[j] || {}).role === 'none' && START_TITLE.test(bareTitle(t, j)) && (() => { const v = t.cols[j].cells.slice(0, rows).filter(x => !blank(x)).map(norm), k = new Set(v).size; return v.length === rows && k >= 2 && k <= 10 && k < v.length; })());
    return js.length === 1 ? js[0] : -1;
  }
  const uniqueCol = (t, j, rows) => { const v = t.cols[j].cells.slice(0, rows).map(x => norm(x ?? '')); return rows > 1 && v.every(Boolean) && new Set(v).size === rows; };
  /* a column that names where each one was kept: Room, Incubator, Shelf, Rack, Chamber, Place, Location, Position; -1 when none */
  const PLACE_TITLE = /(^|[\s_-])(room|rooms|incubator|incubators|shelf|shelves|rack|racks|chamber|chambers|place|location|position|cabinet|growth room)$/i;
  function placeCol(t) { const rows = extent(t).rows; return t.cols.findIndex((c, j) => PLACE_TITLE.test(bareTitle(t, j)) && c.cells.slice(0, rows).some(v => !blank(v))); }
  /* observational data already in: a fresh analysis whose answers say nothing was given */
  const observed = facts => !!(facts && facts.fresh) && !!(facts.answers && facts.answers.o_differs && facts.answers.o_differs.id === 'no');
  /* the sheet shows a shared place: a holder or place column, or a column titled with a holder word */
  const sharedPlace = (t, facts) => withRole(t, 'holder').length > 0 || placeCol(t) >= 0 || t.cols.some((c, j) => holderTitle(t, j, facts));
  const ID_TITLE = /(^|[\s_-])(id|ids|code|codes|identifier|tag|number|no\.?)$/i;
  /* the ID column: titled as an ID (Mouse ID, Plant code, ID) or held as one by the title row, a value in every row and none twice; only one such */
  function clearId(t) {
    const L = labelsOf(t), rows = extent(t).rows, mine = titled(t, 'id', 'id');
    if (mine >= 0) return mine;
    const all = t.cols.map((c, j) => j).filter(j => (L.cols[j] || {}).role === 'none' && uniqueCol(t, j, rows));
    const js = all.filter(j => ID_TITLE.test(bareTitle(t, j)));
    return js.length === 1 ? js[0] : -1;
  }
  /* the measurement columns: groups in rows (one column of repeating words) and one column of numbers: that column; no column of groups:
     every column of numbers (the columns are what is compared). An ID column, a holder and anything already labelled are never taken. */
  function clearMeasures(t) {
    const L = labelsOf(t), rows = extent(t).rows, idc = clearId(t), free = j => (L.cols[j] || {}).role === 'none' && j !== idc && !X.defaultName(t.cols[j].name, j);
    const nums = t.cols.map((c, j) => j).filter(j => free(j) && isNumCol(t, j, rows)), words = t.cols.map((c, j) => j).filter(j => free(j) && repeatsWords(t, j, rows));
    if (!nums.length || t.cols.some((c, j) => free(j) && !nums.includes(j) && !words.includes(j) && t.cols[j].cells.slice(0, rows).some(v => !blank(v)) && !ID_TITLE.test(bareTitle(t, j)) && !holderTitle(t, j))) return [];
    /* numbers only: a column of codes or times (Group 1, 2, 3; Day 0, 7) is not a measurement, and could not be told from one: asked (review, 8 Dec 2026) */
    if (!words.length && nums.some(j => factorLike(t, j, rows))) return [];
    /* groups in rows: a column of numbers that is a code or a time (Batch 1, 2; Day 0, 7) is not the measurement (Daniel, 8 Dec 2026) */
    const real = nums.filter(j => !factorLike(t, j, rows));
    return words.length ? (real.length === 1 ? real : []) : nums;
  }
  const HOLDER_WORDS = ['cage', 'cages', 'pot', 'pots', 'tank', 'tanks', 'box', 'boxes', 'container', 'containers', 'holder', 'holders', 'dish', 'dishes', 'tray', 'trays', 'pen', 'pens', 'flask', 'flasks', 'well', 'wells', 'plate', 'plates'];
  function holderTitle(t, j, facts) { const b = bareTitle(t, j), w = (facts && facts.words) || {}; return [w.holder, w.holders].concat(HOLDER_WORDS).some(x => typeof x === 'string' && x && (b === x.toLowerCase() || b === x.toLowerCase() + ' id' || b === x.toLowerCase() + ' number')); }
  /* the column that says which holder: titled with the field's holder word (Cage, Pot) and its values repeat; only one such */
  function clearHolder(t, facts) {
    const L = labelsOf(t), rows = extent(t).rows;
    const js = t.cols.map((c, j) => j).filter(j => (L.cols[j] || {}).role === 'none' && holderTitle(t, j, facts) && (() => { const v = t.cols[j].cells.slice(0, rows).filter(x => !blank(x)).map(norm); return v.length === rows && new Set(v).size < v.length; })());
    return js.length === 1 ? js[0] : -1;
  }
  /* fill what the sheet clearly gives -> the panel questions settled by it (and so not asked). `done`: those already filled once,
     never filled again (a "Change", or the user's own edit, is respected) */
  function sheetFill(t, facts, done) {
    const out = [], had = new Set(done || []), re = new Set((facts && facts.reask) || []), may = id => !had.has(id) && !re.has(id);
    if (may('start') && !withRole(t, 'start').length) { const j = clearStart(t, facts); if (j >= 0) { labelsOf(t).cols[j] = { role: 'start' }; out.push('start'); } }
    if (may('C1') && extent(t).cols > 1 && !withRole(t, 'measure').length) { const m = clearMeasures(t); if (m.length) { for (const j of m) setRole(t, j, 'measure', true); out.push('C1'); } }
    if (may('C4') && !withRole(t, 'id').length && withRole(t, 'measure').length) { const j = clearId(t); if (j >= 0) { setRole(t, j, 'id'); out.push('C4'); } }
    const tog = togetherFrom(facts);
    if (may('C12') && (tog === 'yes' || (facts && facts.always)) && !withRole(t, 'holder').length) { const j = clearHolder(t, facts); if (j >= 0 && ownHolder(t, j)) out.push('C12'); }
    if ((tog === 'no' || (observed(facts) && !sharedPlace(t, facts))) && !withRole(t, 'holder').length && labelsOf(t).sheet.together !== false) labelsOf(t).sheet.together = false;
    return out;
  }
  function steps(t, ans, facts) {
    const skip = new Set(Object.keys((facts && facts.auto) || {}).filter(k => !((facts && facts.reask) || []).includes(k)));
    return stepsAll(t, ans, facts).filter(x => !skip.has(x));
  }
  function stepsAll(t, ans, facts) {
    const used = extent(t).cols, out = [], always = !!(facts && facts.always);
    const meas = withRole(t, 'measure').length;
    if (used > 1) out.push('C1'); else if (!meas && used === 1) setRole(t, t.cols.findIndex((c, j) => c.cells.some(v => !blank(v)) || !X.defaultName(c.name, j)), 'measure');
    if (withRole(t, 'measure').length > 1) out.push('C2');
    const K = known(t, facts), cmp = compares(t, facts);
    if (cmp) {
      if (!K.start) out.push('C20');
      /* a fresh analysis asks one question about rooms, and the shelving unit, shelf and placement only when the sheet names a place
         (Daniel, 8 Dec 2026: no lab incubator or shelf questions forced on data that do not call for them) */
      const place = !(facts && facts.fresh) || placeCol(t) >= 0;
      /* observational data already in (a fresh analysis where nothing was given): no question about rooms, unless the sheet names a place
         or the title row says where they were kept (Daniel, 8 Dec 2026) */
      if (!K.rooms && !(observed(facts) && !place)) out.push('C21');
      const rooms = K.rooms || (ans.C21 === 'yes' ? 'one' : ans.C21 === 'no' ? 'several' : '');
      if (rooms === 'one' && place) { out.push('C22'); if (ans.C22 === 'yes') out.push('C23'); out.push('C24'); if (ans.C24 === 'none' || ans.C24 === 'order') out.push('C25'); }
      if (rooms === 'several') { if (!K.where) out.push('C26'); out.push('C27'); }
    }
    /* still a step once its own answer put the names in the title row (Back comes to it); an answer the title row no
       longer bears out is not: the title row says */
    const said = ans.C28 === 'yes' ? 'several' : ans.C28 === 'no' ? 'one' : '';
    if ((cmp || labelsOf(t).sheet.differs) && (!K.measurers || K.measurers === said)) out.push('C28');
    if (whoAsked(t, K.measurers ? K : { measurers: said === 'several' ? 'several' : '' }, facts)) out.push('C30');   /* only after "No" (several people), or two people in the title row */
    const tog = togetherFrom(facts);   /* answered in the design: not asked again */
    if (!always && !tog && !(observed(facts) && !sharedPlace(t, facts))) out.push('C11');   /* nor about sharing a cage, unless the sheet shows one */
    /* the ID column: asked unless the title row says of one column that it holds the ID (then that column is the ID
       column). An ID column already picked is never moved for the title row: then the question stays (polish-1, 28 Nov 2026) */
    { const idc = titled(t, 'id', 'id'), cur = withRole(t, 'id');
      if (idc < 0 || cur.some(j => j !== idc)) out.push('C4'); else if (!cur.length) setRole(t, idc, 'id'); }
    if (always || ans.C11 === 'yes' || (tog === 'yes' && ans.C11 !== 'no')) out.push('C12');
    if (cmp && (K.rooms || (ans.C21 === 'no' ? 'several' : '')) === 'several' && roomsByGroup(t, facts) === 'all') out.push('C29');   /* once the ID and the group column are known */
    if (allowCols(t, facts).length) out.push('C31');
    if (scoreWords(t).length) out.push('C32');
    if (blankCells(t).length) out.push('C13');
    out.push('C14'); if (ans.C14 === 'yes') out.push('C15');
    out.push('C17'); out.push('C18');   /* C18: the figure's labels, once the read-back is right (preview v4, 6 Dec 2026) */
    return out;
  }
  /* The panel's own answers are kept beside the sheet, so an Undo, a deleted column or a new paste can leave them
     saying what the labels no longer bear out (review, 27 Nov 2026: Undo took the cages away and the panel carried
     on). Checked on every refresh: -> { ans: the answers the labels still bear out, open: the first question that is
     not settled, or null }. They shared and no column says which holder: the sharing question itself is open. */
  function check(t, ans0, facts) {
    const ans = Object.assign({}, ans0), L = labelsOf(t), has = r => withRole(t, r).length > 0;
    if (L.sheet.together === true && !has('holder')) delete ans.C11;
    if (ans.C11 === 'no' && L.sheet.together !== false) delete ans.C11;
    if (ans.C11 === 'yes' && L.sheet.together === false) delete ans.C11;
    if ((ans.C4 === 'column' && !has('id')) || (ans.C4 === 'rows' && has('id'))) delete ans.C4;
    if (ans.C26 !== undefined && !has('above')) delete ans.C26;
    const said = id => () => ans[id] !== undefined;
    const settled = { C20: said('C20'), C21: said('C21'), C22: said('C22'), C23: said('C23'), C24: said('C24'), C25: said('C25'), C26: () => has('above'), C27: said('C27'), C28: said('C28'), C29: said('C29'), C30: said('C30'),
      C1: () => has('measure'), C2: () => !!L.sheet.differs, C11: () => ans.C11 !== undefined, C4: () => ans.C4 !== undefined, C12: () => L.sheet.together === true && has('holder'),
      C13: () => ans.C13 === 'leave' || !blankCells(t, true).length, C14: () => ans.C14 !== undefined, C15: () => true, C31: () => allowCols(t, facts).every(j => ans['C31:' + j] !== undefined || L.cols[j].compare === 'allow'), C32: () => scoreWords(t).every(x => orderHas(L, x)),
      C17: () => ans.C17 === 'yes', C18: () => ans.C18 === 'yes' || !!(t.meta && t.meta.figure) };
    /* a fill from the sheet the labels no longer bear out (an Undo, a deleted column): its question is asked again */
    const auto = Object.assign({}, (facts && facts.auto) || {}), bears = { C1: () => has('measure'), C4: () => has('id'), C12: settled.C12, start: () => has('start') };
    const drop = Object.keys(auto).filter(k => bears[k] && !bears[k]()); for (const k of drop) delete auto[k];
    const open = steps(t, ans, Object.assign({}, facts, { auto })).find(id => !settled[id]()) || null;
    if (open && open !== 'C17' && open !== 'C18') delete ans.C17;
    return { ans, open, drop };
  }

  /* What the test chooser (wizard.js, the Analyse page) is told from the labels, so that it does not ask again what
     the panel was told (Daniel, 24 Nov 2026: tests are offered after the data are annotated): the measurement, the
     groups, and what is counted. They shared a holder: the holder's column is the one that names each individual,
     and its rows are averaged. The same measurement on several dates: the dates are matched within each row.
     -> the chooser's answers, or { refuse: why no test is offered }. */
  function chooserFor(t, W) {
    const S = labelsOf(t).sheet, meas = withRole(t, 'measure'), g = withRole(t, 'given')[0], id = withRole(t, 'id')[0], h = withRole(t, 'holder')[0], ab = S.reached === 'above' ? withRole(t, 'above')[0] : undefined;
    const no = (why, v) => ({ refuse: tr(why, Object.assign({}, W || {}, v || {})) + ' ' + tr(CHOOSE.none) });
    if (!meas.length || typeof S.together !== 'boolean') return no(CHOOSE.notAsked);
    if (S.together && h === undefined) return no(CHOOSE.noHolder);
    const base = { question: 'compare', design: 'independent', layout: 'long', value: null, group: null, subject: null, average: true, wide: [] };
    if (S.layout === 'wide' && S.differs !== 'measurements') {
      if (S.together) return no(CHOOSE.wideShared);
      /* `open`: each row is one individual here, so the Result page may still be opened; it offers no test and presets nothing */
      if (g !== undefined) return Object.assign(no(CHOOSE.wideGroups, { Column: t.cols[g].name }), { open: true });
      return Object.assign(base, { design: S.differs === 'when' ? 'paired' : 'independent', layout: 'wide', wide: meas });
    }
    return Object.assign(base, { value: meas[0], group: g === undefined ? null : g, subject: ab !== undefined ? ab : S.together ? h : id === undefined ? null : id });   /* the room, when the room is the unit */
  }

  /* ---- the panel in the page ---- */
  const doc = root.document;
  let sumEl = null, sumOpen = false;
  let host = null, body = null, intro = null, slot = null, cq = null, tick = null, tipEl = null, noteEl = null, sizer = null, railBtn = null, sideBtn = null, drawn = '';
  const sw = {};
  /* the two panels are the viewer's to set (Daniel, 27 Nov 2026): the left list shown or hidden, the right panel's
     width in rem, and its dock side ('left' or 'right'), kept on this computer (localStorage "tally.panels", an internal name that never changes) */
  const W_MIN = 18, W_MAX = 60, W_START = 23.5, PANELS = 'tally.panels';   /* calm default panel width (~365px), resizable by dragging */
  const panels = { rail: true, width: W_START, side: 'right' };
  try { const o = JSON.parse(root.localStorage.getItem(PANELS) || 'null'); if (o && typeof o === 'object') { if (o.rail === false) panels.rail = false; if (typeof o.width === 'number' && o.width >= W_MIN && o.width <= W_MAX) panels.width = o.width; if (o.side === 'left' || o.side === 'right') panels.side = o.side; } } catch { /* no storage: as drawn */ }
  const keepPanels = () => { try { root.localStorage.setItem(PANELS, JSON.stringify(panels)); } catch { /* lasts this visit */ } };
  const rem = () => parseFloat(root.getComputedStyle(doc.documentElement).fontSize) || 16;
  /* the widest the panel may be: the sheet keeps at least 30% of the page's width, and never less than 14 rem */
  const widest = () => { const data = doc.getElementById('data'), w = data ? data.clientWidth / rem() : 0; return Math.max(W_MIN, Math.min(W_MAX, w ? Math.floor(Math.min(w * 0.7, w - 14)) : W_MAX)); };
  function setWidth(w, save) {
    const max = widest(); panels.width = Math.round(Math.max(W_MIN, Math.min(max, w)) * 10) / 10;
    const data = doc.getElementById('data'); if (data) data.style.setProperty('--rp-w', panels.width + 'rem');
    if (sizer) { sizer.setAttribute('aria-valuenow', String(Math.round(panels.width))); sizer.setAttribute('aria-valuemin', String(W_MIN)); sizer.setAttribute('aria-valuemax', String(max)); }
    if (save) keepPanels();
    if (root.Grid.fill) root.Grid.fill(); root.Grid.render(true);
  }
  function setRail(on, save) {
    panels.rail = !!on; doc.body.classList.toggle('railoff', !panels.rail);
    if (railBtn) { railBtn.setAttribute('aria-expanded', String(panels.rail)); railBtn.setAttribute('aria-label', tr(panels.rail ? WORDS.railHide : WORDS.railShow)); railBtn.title = tr(panels.rail ? WORDS.railHide : WORDS.railShow); railBtn.firstChild.textContent = panels.rail ? '‹' : '›'; }
    if (save) keepPanels();
    setWidth(panels.width, false);
  }
  function setSide(side, save) {
    panels.side = side === 'left' ? 'left' : 'right';
    if (doc && doc.body) doc.body.classList.toggle('rp-left', panels.side === 'left');
    if (sideBtn) {
      const left = panels.side === 'left', lbl = tr(left ? WORDS.dockRight : WORDS.dockLeft);
      /* one fixed name for where it goes, no pressed state (a screen reader said both); the window drawing has its tile on that side */
      sideBtn.setAttribute('aria-label', lbl); sideBtn.title = lbl;
      sideBtn.classList.toggle('to-r', left);
      if (!sideBtn.firstChild && root.TallyIcons) sideBtn.append(root.UI.el('i', { class: 'i', svg: root.TallyIcons.svg('dock') }));
    }
    if (save) keepPanels();
    if (root.Grid && root.Grid.fill) root.Grid.fill();
    if (root.Grid) root.Grid.render(true);
    if (root.TallyQuick && root.TallyQuick.redraw) root.TallyQuick.redraw();
  }
  function mount() {
    const data = doc.getElementById('data'); if (!data) return false;
    if (host && host.parentNode === data) return true;
    /* one arrow for both: Redo's is the same drawing turned round (panel.css) */
    const { el } = root.UI, ic = () => root.TallyIcons ? el('i', { class: 'i', svg: root.TallyIcons.svg('undo') }) : null;
    const swb = m => (sw[m] = el('button', { type: 'button', class: 'rp-swb', 'data-mode': m, 'aria-pressed': String(m === 'label'), text: tr(WORDS[m]), onclick: () => setMode(m) }));
    const ur = (k, fn) => el('button', { type: 'button', class: 'rp-ur', 'data-do': k, onclick: () => { fn(); root.Grid.focus(); } }, ic(), el('span', { text: tr(WORDS[k]) }));
    intro = el('div', { class: 'rp-card' });
    slot = el('div', { class: 'rp-q' });
    const box = el('input', { type: 'checkbox', id: 'rp-copy', onchange: () => { if (own) { keep(own.pid, { copy: box.checked }); if (TP()) TP().redraw(); } } });
    tick = el('label', { class: 'rp-tick', hidden: true }, box, el('span', { text: tr(WORDS.copy) }));
    cq = el('div', { class: 'rp-q rp-cq', hidden: true });
    sumEl = el('details', { class: 'rp-sum', hidden: true, ontoggle: () => { sumOpen = sumEl.open; } });
    noteEl = el('p', { class: 'rp-note', role: 'alert', hidden: true });
    body = el('div', { class: 'rp-body' }, el('div', { class: 'rp-in' }, noteEl, intro, slot, cq, tick, sumEl));
    tipEl = el('p', { class: 'rp-tip', hidden: true });
    /* the panel's inner edge: dragged, or moved with the arrow keys (Home and End: narrowest and widest) */
    sizer = el('div', { class: 'rp-size', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': tr(WORDS.width), title: tr(WORDS.width),
      onkeydown: e => { const left = panels.side === 'left', d = { ArrowLeft: left ? -1 : 1, ArrowRight: left ? 1 : -1 }[e.key]; if (d) { e.preventDefault(); setWidth(panels.width + d, true); } else if (e.key === 'Home') { e.preventDefault(); setWidth(W_MIN, true); } else if (e.key === 'End') { e.preventDefault(); setWidth(W_MAX, true); } },
      onpointerdown: e => { if (e.button !== 0) return; e.preventDefault(); sizer.setPointerCapture(e.pointerId); const rect = host.getBoundingClientRect(), left = panels.side === 'left'; const move = ev => setWidth((left ? ev.clientX - rect.left : rect.right - ev.clientX) / rem(), false); const up = () => { for (const k of ['pointermove']) sizer.removeEventListener(k, move); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) sizer.removeEventListener(k, up); keepPanels(); }; sizer.addEventListener('pointermove', move); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) sizer.addEventListener(k, up); } });   /* the drag ends when the pointer is let go, cancelled or lost */
    sideBtn = el('button', { type: 'button', class: 'rp-side', 'data-do': 'side', onclick: () => setSide(panels.side === 'left' ? 'right' : 'left', true) });
    host = el('aside', { id: 'rpanel', class: 'rp', 'aria-label': tr(WORDS.label) }, sizer,
      el('div', { class: 'rp-top' }, el('div', { class: 'rp-sw', role: 'group' }, swb('label'), swb('test')), el('div', { class: 'rp-acts' }, ur('undo', root.Grid.undo), ur('redo', root.Grid.redo), sideBtn)),
      body, tipEl);
    railBtn = el('button', { type: 'button', class: 'rp-rail', onclick: () => setRail(!panels.rail, true) }, el('span', { 'aria-hidden': 'true' }));
    data.append(railBtn, host);
    data.addEventListener('pointerdown', sheetDown, true); data.addEventListener('pointermove', sheetMove, true); for (const k of ['pointerup', 'pointercancel']) root.addEventListener(k, () => { dragging = false; });
    if (root.TallyApp) { root.TallyApp.colMark = colMark; root.TallyApp.rowMark = rowMark; root.TallyApp.rowTag = rowTag; root.TallyApp.cellMark = cellMark; root.TallyApp.pickKey = pickKey; }
    setRail(panels.rail, false);
    setSide(panels.side, false);
    drawn = '';
    return true;
  }
  /* "Choose test" opens the project's Result page (design analyse A2) at its list of every test (test-list.js), the one place a test is picked and run: it
     reads the labels the panel wrote (handover.js), so it counts the pots or cages and does not ask again. The old
     Analyse page is not opened from here any more (docs/jobs/full-picture/PAGE.md section 5, job 2: one answer to
     "which test"). Where what is counted is not settled yet (chooserFor), no test is offered, the panel says why and
     the Result page is not opened. Where the chooser refuses but may still be opened (`open`: groups and several
     measurement columns), the Result page opens, offering no test, and the panel keeps the reason for when the user
     comes back. A sheet the panel has not labelled opens the Result page as it is. "Label the data" is this panel. */
  function say(text) { if (!noteEl) return; noteEl.textContent = text || ''; noteEl.hidden = !text; }
  function setMode(m) {
    if (m !== 'test' || !root.TallyApp) return refresh();
    const t = root.TallyApp.table();
    if (X.pending(t)) return say(tr(ARRIVE.wait));
    if (own && t && labelsOf(t).cols.some(c => c.role !== 'none')) {
      writeLabels();
      const L = labelsOf(t), S = L.sheet || {}, meas = withRole(t, 'measure'), g = withRole(t, 'given')[0];
      /* Multi-timepoint wide dataset (3+ dates/timepoints) with a group column (such as Day 1..Day 8 by Sex):
         hand straight off to TallyQuick's repeated-measures + per-timepoint comparison instead of refusing (Daniel, 13 Dec 2026) */
      if (S.layout === 'wide' && S.differs === 'when' && !S.together && meas.length >= 3 && g !== undefined && root.TallyQuick && root.TallyQuick.pick && root.TALLY_GUIDE_DEFAULT !== true) {
        say('');
        S.chosenPlotSpec = { mode: 'timecourse', cols: meas.slice(), group: g, paired: true };
        if (root.TallyQuick.guide) root.TallyQuick.guide(false);
        root.TallyQuick.pick('rmanova', { layout: 'wide', cols: meas.slice(), paired: true, splitGroup: g, timeCourse: true, goTo: 'result' });
        return;
      }
      const c = chooserFor(t, words());
      if (c.refuse && !c.open) return say(c.refuse);
      say(c.refuse || '');
    } else say('');
    /* "Choose test" is always the way to the list of every test (TS-W-9), also where a result is already shown */
    if (root.TallyResult && root.TallyResult.openList) root.TallyResult.openList();
    root.TallyApp.show('result');
  }


  /* ---- the question engine in the panel (qflow.js's page and hooks, unchanged) ---- */
  const TP = () => root.TrialPlayer, Q = () => root.TallyQuestions, PR = () => root.TallyProjects;
  let own = null, quiet = false;                 // own: the project whose questions the panel is showing
  /* the panel's own record of a project: { plan: the plan's place in the flow while the panel has the engine,
     at: the panel's question, back: the panel's own way back, copy: the tick, col: where the column questions are
     (stage: 'pre' the two about the measurement columns, 'engine' the engine's questions, 'post' the rest; eng: the
     engine's were finished once; done; at; the answers that are not labels; the sets being selected) }; checked on reading */
  const KEY = 'tally.panel.v1.p.';
  const unstored = Object.create(null);   /* the untouched launch project's record (project.js draft), not stored */
  function mem(pid) {
    let o = null; try { o = JSON.parse((pid in unstored ? unstored[pid] : root.localStorage.getItem(KEY + pid)) || 'null'); } catch { o = null; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
    const p = o.plan && typeof o.plan === 'object' && Number.isInteger(o.plan.at) && o.plan.at >= 0 ? { at: o.plan.at, history: Array.isArray(o.plan.history) ? o.plan.history.filter(Number.isInteger).slice(-500) : [], returnTo: Number.isInteger(o.plan.returnTo) ? o.plan.returnTo : null } : null;
    const c = o.col && typeof o.col === 'object' ? o.col : {}, ans = {};
    if (c.ans && typeof c.ans === 'object') for (const k of Object.keys(QS)) if (typeof c.ans[k] === 'string' && c.ans[k].length < 20) ans[k] = c.ans[k];
    const col = { stage: ['pre', 'engine', 'post'].includes(c.stage) ? c.stage : 'pre', eng: c.eng === true, done: c.done === true, at: typeof c.at === 'string' && Object.prototype.hasOwnProperty.call(QS, c.at) ? c.at : null, ans, sets: Array.isArray(c.sets) ? c.sets.slice(0, 2000).filter(Array.isArray).map(x => x.filter(Number.isInteger).slice(0, 5000)) : [],
      /* answered before the panel asked (TASK 1, 8 Dec 2026): pre, the engine's questions answered in Experimental Design when the panel first
         opened (null: not looked yet); auto, the panel's questions the sheet filled; reask, those the user chose to answer again ("Change") */
      pre: Array.isArray(c.pre) ? c.pre.filter(x => SET.has(x)) : null, fresh: c.fresh === true, auto: {}, once: Array.isArray(c.once) ? c.once.filter(x => ['C1', 'C4', 'C12', 'start'].includes(x)) : [], reask: Array.isArray(c.reask) ? c.reask.filter(x => typeof x === 'string' && (x === 'start' || SET.has(x) || Object.prototype.hasOwnProperty.call(QS, x))).slice(0, 100) : [] };
    if (c.auto && typeof c.auto === 'object') for (const k of ['C1', 'C4', 'C12', 'start']) if (c.auto[k] === 'sheet') col.auto[k] = 'sheet';
    return { plan: p, at: typeof o.at === 'string' && SET.has(o.at) ? o.at : null, copy: o.copy === true, back: Array.isArray(o.back) ? o.back.filter(Number.isInteger).slice(-200) : [], col };
  }
  function keep(pid, change) { const o = Object.assign(mem(pid), change); if (!(!root.TallyProjects || !root.TallyProjects.draft || root.TallyProjects.draft.may(pid))) { unstored[pid] = JSON.stringify(o); return o; } delete unstored[pid]; try { root.localStorage.setItem(KEY + pid, JSON.stringify(o)); } catch { /* no storage: lasts while the panel is open */ } return o; }
  const qfHome = () => doc.getElementById('questions');
  const qfNode = () => (slot && slot.querySelector('.pg.qf')) || (qfHome() && qfHome().querySelector('.pg.qf'));
  const silently = fn => { const was = quiet; quiet = true; try { return fn(); } finally { quiet = was; } };
  /* go to one of the panel's questions with the engine's own goto, leaving no trace of the screens between: the way
     back stays the panel's own, and "Back to where I was" is not offered */
  function jump(id) {
    const T = TP(), flow = T.flow(), i = flow.indexOf(id); if (i < 0) return false;
    let st = T.state(); const h = (st.history || []).length;
    st.returnTo = i;
    T.goto(id);
    st = T.state();
    if (flow[st.at] !== id) { st.returnTo = null; return false; }   /* a locked part: the engine did not go */
    const more = !!st.history && st.history.length > h;
    if (more) st.history.length = h;
    st.advice = null;
    root.TRIAL_HOST.save(st);
    if (own) keep(own.pid, { at: id });
    if (more) T.redraw();   /* drawn again, so Back is offered only where the panel has a question before this one */
    return true;
  }
  /* the engine's questions the title row or datasheet structure already answers: written into the run and skipped unless re-asked */
  function fromTitle(st) {
    const t = root.TallyApp && root.TallyApp.table(), o = titleAnswers(t), A = st.answers || (st.answers = {}); let changed = false;
    const reask = own ? colState().reask : [];
    if (!(A.o_differs && A.o_differs.id === 'yes')) delete o.o_given;   /* a name only for something that was given */
    /* Datasheet with unique IDs per row and a single measurement column cannot be a crossover: skip o_cross unless user asks to change it */
    if (t && !reask.includes('o_cross') && A.o_cross === undefined && withRole(t, 'measure').length <= 1) {
      const idCol = withRole(t, 'id')[0] !== undefined ? withRole(t, 'id')[0] : t.cols.findIndex((c, j) => {
        const vals = c.cells.slice(0, extent(t).rows).map(v => String(v ?? '').trim()).filter(Boolean);
        return vals.length >= 4 && new Set(vals).size === vals.length && D.columnInfo(c).kind === 'text';
      });
      if (idCol >= 0) {
        const vals = t.cols[idCol].cells.slice(0, extent(t).rows).map(v => String(v ?? '').trim()).filter(Boolean);
        if (vals.length >= 4 && new Set(vals).size === vals.length) o.o_cross = { id: 'one' };
      }
    }
    /* When already told the measurement was taken once at the end, do not ask whether groups were measured on every day */
    if (!reask.includes('s_mday_done') && A.s_mday_done === undefined && A.o_when && A.o_when.id === 'once') {
      o.s_mday_done = { id: 'one' };
    }
    /* only where nothing was answered: the title row never overwrites a name the user gave ("Beta-glucan" stays, never "Diet"; Daniel, 8 Dec 2026) */
    for (const [k, v] of Object.entries(o)) if (A[k] === undefined || A[k] === null || A[k] === '') { A[k] = v; changed = true; }
    if (changed && root.TRIAL_HOST) root.TRIAL_HOST.save(st);
    return new Set(Object.keys(o));
  }
  /* the next of the panel's questions that applies, after the engine's place i (or from the start) */
  function nextId(i, unanswered) {
    const T = TP(), flow = T.flow(), cut = fromTitle(T.state()), on = new Set(T.shownIds()), A = T.state().answers || {};
    const pre = preSkip();
    return flow.slice(i + 1).find(x => SET.has(x) && !REPLACED.includes(x) && !cut.has(x) && !pre.has(x) && on.has(x) && (!unanswered || A[x] === undefined)) || null;
  }
  /* the engine's questions answered in Experimental Design before the panel first opened on this project: passed over, never asked again
     (Daniel, 8 Dec 2026, TASK 1), unless "Change" in the summary asked for one again */
  function preSkip() { if (!own || !TP()) return new Set(); const c = colState(), A = TP().state().answers || {}; return new Set((c.pre || []).filter(x => !c.reask.includes(x) && A[x] !== undefined)); }
  function notePre(st) {
    const c = colState(); if (Array.isArray(c.pre)) return;
    const m = mem(own.pid), used = !!(m.at || c.eng || m.back.length), on = new Set(TP().shownIds()), A = st.answers || {};
    setCol({ pre: used ? [] : ASK.filter(x => !REPLACED.includes(x) && on.has(x) && A[x] !== undefined) });
  }
  /* the engine question the panel opens on: where it was, else the first not answered, else the first not passed over; null: none to ask */
  function firstEngine() { const m = mem(own.pid); return (m.at && !preSkip().has(m.at) ? m.at : null) || nextId(-1, true) || nextId(-1, false); }
  /* past the engine's part without drawing it: the labels, then the panel's own questions after it */
  function pastEngine(quietly) { writeLabels(); setCol({ stage: 'post', eng: true, done: false, at: order().find(x => !PRE.includes(x)) }); if (!quietly) { refresh(); root.Grid.render(true); } }
  /* what the sheet clearly gives, filled once (one step for Undo); tried again only when the columns or their labels change */
  let lastFill = '';
  function autoFill() {
    const t = root.TallyApp.table(); if (!t) return;
    const c = colState(), f = facts(), sig = own.pid + '|' + t.rows + '|' + t.cols.map(x => x.name).join('\u0000') + '|' + JSON.stringify(labelsOf(t).cols.map(x => x.role)) + '|' + JSON.stringify(c.auto) + '|' + c.reask.join(',') + '|' + togetherFrom(f) + '|' + observed(f);
    if (sig === lastFill) return;
    lastFill = sig;
    /* `once`: filled before, never again, also after the user took the fill away (only "Change" clears it) (review, 8 Dec 2026) */
    const done = c.once.concat(Object.keys(c.auto));
    let would = []; try { const copy = JSON.parse(JSON.stringify({ name: t.name, rows: t.rows, cols: t.cols, meta: t.meta })); would = sheetFill(copy, f, done); } catch { would = []; }
    const together = (togetherFrom(f) === 'no' || (observed(f) && !sharedPlace(t, f))) && !withRole(t, 'holder').length && labelsOf(t).sheet.together !== false;
    if (!would.length && !together) return;
    let got = [];
    edit(tt => { got = sheetFill(tt, f, done); });   /* one step for Undo */
    if (got.length) { const a = Object.assign({}, colState().auto); for (const x of got) a[x] = 'sheet'; setCol({ auto: a, once: [...new Set(colState().once.concat(got))] }); }
  }
  /* ---- the summary: each fact the panel did not ask because the design or the sheet had said it, with "Change" ----
     -> [{ key, q: the question as it would be asked, a: the answer, change }] */
  function answerOf(id, v) {
    const sh = TP().shown(id); if (!sh) return null;
    const lab = x => { const o = (sh.options || []).find(y => y.id === x); return o ? o.label : ''; };
    let a = '';
    if (typeof v === 'string') a = v;
    else if (v && typeof v === 'object' && typeof v.text === 'string' && v.text.trim()) a = v.text.trim();   /* what was typed ("Control (high-fat diet)"), never "Something else (type it)" */
    else if (v && typeof v === 'object') a = Array.isArray(v.ids) ? v.ids.map(lab).filter(Boolean).join(', ') : v.id !== undefined ? lab(v.id) || (typeof v.text === 'string' ? v.text : '') : typeof v.v === 'string' || typeof v.v === 'number' ? String(v.v) + (v.unit ? ' ' + v.unit : '') : '';
    return a ? { q: sh.text, a: String(a).slice(0, 120) } : null;
  }
  function knownFacts() {
    if (!own || !TP() || !TP().state().pack) return [];
    const t = root.TallyApp.table(), st = TP().state(), A = st.answers || {}, c = colState(), f = facts(), W = words(), out = [];
    const about = TP().about();
    if (about.pack && about.pack.id !== 'neutral' && about.pack.name) out.push({ key: 'field', q: tr(WORDS.field), a: about.pack.name, change: () => { st.pack = null; root.TRIAL_HOST.save(st); TP().redraw(); refresh(); } });
    for (const id of preSkip()) { if (id === 'o_summary') continue; const x = answerOf(id, A[id]); if (x) out.push(Object.assign(x, { key: id, change: () => again(id) })); }
    const K = known(t, f), from = K.from || {}, ansLab = (qid, v) => { const q = QS[qid], hit = q.answers && q.answers.find(z => z[0] === v); return hit ? tr(hit[1], W) : ''; };
    const D2 = { start: ['C20', { one: 'no', several: 'yes' }], rooms: ['C21', { one: 'yes', several: 'no' }], measurers: ['C28', { one: 'no', several: 'yes' }] };
    for (const k of Object.keys(D2)) { const [qid, map] = D2[k]; if (!from[k] || from[k] === 'title') continue; out.push({ key: qid, q: ask(qid, W), a: ansLab(qid, map[K[k]]), change: () => again(qid) }); }
    const tg = togetherFrom(f); if (tg && !f.always) out.push({ key: 'C11', q: ask('C11', W), a: ansLab('C11', tg), change: () => again('C11') });
    const names = js => js.map(j => X.spoken(t, j)).join(', ');
    if (c.auto.C1 && !c.reask.includes('C1')) out.push({ key: 'C1', q: tr(WORDS.measCols), a: names(withRole(t, 'measure')), change: () => again('C1') });
    if (c.auto.C4 && !c.reask.includes('C4')) out.push({ key: 'C4', q: tr(WORDS.idCol), a: names(withRole(t, 'id')), change: () => again('C4') });
    if (c.auto.start && !c.reask.includes('start')) out.push({ key: 'start', q: tr(WORDS.startCol), a: names(withRole(t, 'start')), change: () => again('start') });
    if (c.auto.C12 && !c.reask.includes('C12')) out.push({ key: 'C12', q: tr(WORDS.holderCol, W), a: names(withRole(t, 'holder')), change: () => again('C12') });
    /* the title row's own answers: changed where they are typed */
    const T0 = titleRow(t);
    for (const k of ['started', 'kept', 'by']) if (T0[k].length) out.push({ key: 'title:' + k, q: tr(WORDS[k]), a: T0[k].map(x => x.value).join(', ').slice(0, 120), change: () => { sumOpen = false; sumEl.open = false; if (root.TallyLabels) { root.TallyLabels.start(T0[k][0].cols[0]); root.Grid.render(true); const b = doc.querySelector('#data .glab .lc.open [data-k="' + k + '"]'); if (b) b.focus(); } } });
    return out.filter(x => x.a);
  }
  /* "Change": the question is asked again, in its place in the panel */
  function again(id) {
    const c = colState(), reask = c.reask.includes(id) ? c.reask : c.reask.concat(id), auto = Object.assign({}, c.auto); delete auto[id];
    sumOpen = false; if (sumEl) sumEl.open = false;   /* the question asked again is in view, with the focus (review, 8 Dec 2026) */
    const ans = Object.assign({}, c.ans); if (id === 'C11') delete ans.C11;
    fresh(); say('');
    /* the start batch has no question: Change takes the label off its column (one Undo step) and it is not read from the sheet again */
    if (id === 'start') { setCol({ reask, auto }); edit(t => { const L = labelsOf(t); for (const j of withRole(t, 'start')) L.cols[j] = { role: 'none' }; }); lastFill = ''; refresh(); return; }
    if (SET.has(id)) { setCol({ reask, auto, stage: 'engine', done: false }); keep(own.pid, { at: id }); jump(id); refresh(); return toQuestion(); }
    setCol({ reask, auto, ans, done: false, stage: PRE.includes(id) ? 'pre' : 'post', at: id });
    lastFill = ''; refresh(); root.Grid.render(true); toQuestion();
  }
  function toQuestion() {
    if (body) body.scrollTop = 0;
    Promise.resolve().then(() => { const b = (!cq.hidden ? cq : slot).querySelector('.ans, input, button.primary'); if (b && b.focus) b.focus({ preventScroll: true }); });
  }
  function drawSum() {
    if (!sumEl) return;
    const list = (() => { try { return knownFacts(); } catch { return []; } })();
    /* the blank-cell card runs its table down to Back and Next (round 6, 5 Dec 2026): no summary under it */
    const tall = cq && !cq.hidden && cq.dataset.card === 'C13';
    sumEl.hidden = !list.length || tall; if (!list.length) { sumEl.replaceChildren(); return; }
    const { el } = root.UI;
    sumEl.replaceChildren(el('summary', {}, el('span', { text: tr(WORDS.known) }), el('span', { class: 'rp-sumn', text: ' (' + list.length + ')' })),
      el('ul', {}, list.map(x => el('li', { 'data-key': x.key }, el('span', { class: 'rp-sq', text: x.q }), el('span', { class: 'rp-sa', text: x.a }),
        el('button', { type: 'button', class: 'rp-chg', 'aria-label': tr(WORDS.change) + ': ' + x.q, text: tr(WORDS.change), onclick: x.change })))));
    sumEl.open = sumOpen;
  }
  /* the plan's own place in the flow, given back to the engine's run */
  function restore(pid, st) {
    const p = mem(pid).plan; if (!p) return false;
    const n = TP().flow().length;
    st.at = Math.min(p.at, n - 1); st.history = p.history.filter(i => i >= 0 && i < n); st.returnTo = p.returnTo; st.advice = null;
    root.TRIAL_HOST.save(st);
    keep(pid, { plan: null });
    return true;
  }
  function take() {
    if (!Q() || !TP() || !TP().flow || !root.TRIAL_HOST || !PR() || !PR().project()) return false;
    const pid = PR().currentId(), node = qfNode(); if (!node) return false;
    if (own && own.pid === pid && node.parentNode === slot) return true;
    slot.append(node);
    silently(() => Q().sync());                       /* the engine holds this project's run */
    const st = TP().state(), m = mem(pid);
    if (!m.plan) keep(pid, { plan: { at: st.at, history: (st.history || []).slice(), returnTo: st.returnTo == null ? null : st.returnTo } });
    { const n = TP().flow().length; st.history = m.back.filter(i => i >= 0 && i < n); }   /* the panel's own way back */
    own = { pid };
    root.TRIAL_HOST.save(st);
    if (!st.pack) { TP().redraw(); return true; }      /* qflow asks the field first, in its own words */
    /* a fresh analysis: the data are on the sheet, so they were collected and seen; "Have you collected any results ...?" is not asked
       (Daniel, 8 Dec 2026), and the summary lists it with Change. `fresh`: no Experimental Design came before */
    if (!(st.answers || {}).g_data && !Array.isArray(colState().pre)) { (st.answers || (st.answers = {})).g_data = { id: 'seen' }; root.TRIAL_HOST.save(st); setCol({ fresh: true }); }
    notePre(st);
    const at = firstEngine();
    if (at) { const i = TP().flow().indexOf(at); while (st.history.length && st.history[st.history.length - 1] === i) st.history.pop(); jump(at); }   /* the way back never leads to the question itself */
    return true;
  }
  function leave() {
    if (!own || !TP()) return;
    const pid = own.pid, node = qfNode(), home = qfHome(), st = TP().state();
    if (node && home && node.parentNode !== home) home.insertBefore(node, home.firstChild);
    keep(pid, { back: (st.history || []).slice(-200) });
    restore(pid, st);
    own = null;
    if (tick) tick.hidden = true;
    if (PR() && PR().currentId() === pid) silently(() => TP().reopen());
  }
  /* every screen the engine draws (qflow's onShown) */
  function shown(q, st) {
    if (quiet) return;
    if (!own) {   /* a page closed while the panel had the engine: the plan's place back */
      const pid = PR() && PR().project() ? PR().currentId() : null;
      if (pid && st && mem(pid).plan && restore(pid, st)) silently(() => TP().reopen());
      return;
    }
    if (!st.pack) return;
    if (colState().stage !== 'engine') { Promise.resolve().then(refresh); return; }   /* a question about the columns is in hand: the engine waits */
    if (q && SET.has(q.id) && !REPLACED.includes(q.id) && !fromTitle(st).has(q.id) && !preSkip().has(q.id)) { keep(own.pid, { at: q.id }); after(q, st); return; }
    const to = nextId(st.at, false);
    if (!to || !jump(to)) done();
  }
  /* after the engine's last question: the rest of the questions about the columns, then the tests */
  function done() { writeLabels(); const pid = own.pid; Promise.resolve().then(() => { if (!own || own.pid !== pid) return; setCol({ stage: 'post', eng: true, done: false, at: order().find(x => !PRE.includes(x)) }); refresh(); root.Grid.render(true); }); }   /* once the engine has finished drawing */
  /* what the panel adds round the engine's screen: the opening lines before the first answer, the tick, the columns lit */
  function after(q, st) {
    writeLabels();
    const t = root.TallyApp.table(), A = st.answers || {}, meas = t ? withRole(t, 'measure') : [];
    intro.hidden = true;
    const per = q.id === 'o_kind' && meas.length > 1, copy = mem(own.pid).copy;
    tick.hidden = !per; tick.firstChild.checked = copy;
    drawSum();
    if (per && root.Grid.select) root.Grid.select(0, meas[0], Math.max(0, extent(t).rows - 1), copy ? meas[meas.length - 1] : meas[0]);
  }
  /* the answers as the hand-over's labels, kept with the sheet (and so with the project) whenever they change */
  let writing = false;
  function facts() {
    const T = TP(), st = T.state(), on = new Set(T.shownIds()), answers = {};
    for (const [k, v] of Object.entries(st.answers || {})) if (on.has(k)) answers[k] = v;
    const about = T.about();
    const packs = root.TRIAL_PACKS || {}, holderWords = Object.values(packs).flatMap(p => (p && p.words ? [p.words.holder, p.words.holders] : []));
    /* a field whose subjects are always kept together is never asked "alone or together" (the pack's housing: always) */
    const always = !!(st.pack && Object.prototype.hasOwnProperty.call(packs, st.pack) && packs[st.pack].features && packs[st.pack].features.housing === 'always');
    const c = own ? mem(own.pid).col : null;
    return { answers, words: (about.pack && about.pack.words) || {}, holderWords, always, copy: !!(own && mem(own.pid).copy), groups: !!(c && c.stage === 'post' && (c.ans.C4 !== undefined || !!c.auto.C4 || (root.TallyApp.table() && titled(root.TallyApp.table(), 'id', 'id') >= 0))), ans: c ? c.ans : null,
      auto: c ? c.auto : {}, reask: c ? c.reask : [], fresh: !!(c && c.fresh) };
  }
  function writeLabels() {
    if (!own || writing || !TP() || !TP().state().pack) return;
    const t = root.TallyApp.table(); if (!t) return;
    const before = JSON.stringify((t.meta && t.meta.labels) || null);
    try { engineInto(t, facts()); } catch { return; }
    if (JSON.stringify(t.meta.labels) === before) return;
    writing = true; try { root.TallyApp.changed(); } finally { writing = false; }
  }

  /* ---- the questions about the columns, in the page: the two about the measurement columns first (the engine's
     "Is {measure} ..." and its tick need them), then the engine's questions, then the rest and the read-back ---- */
  const PRE = ['C1', 'C2'];
  /* what is being picked on the sheet and typed in the card, until its button is pressed: rows (C12, C15), empty
     cells as "row,col" (C13), the reason, and the part of the card in hand (C12: 'rows' or 'column'; C13: '' or
     'pick'; C15: 'rows', 'why', 'remove') */
  let picks = new Set(), cells = new Set(), anchor = null, dragging = false, reason = '', part = '', whoWas = '';   /* whoWas: the title row's people when the box of C28 opened */
  const fresh = () => { picks = new Set(); cells = new Set(); anchor = null; reason = ''; part = ''; };
  const cap = w => (w ? w[0].toUpperCase() + w.slice(1) : '');
  const colState = () => mem(own.pid).col;
  const setCol = change => keep(own.pid, { col: Object.assign(colState(), change) }).col;
  /* The words of the questions. A study never borrows another field's words (manager, 26 Nov 2026): they are the
     chosen field's own (its pack), and when there is no pack, or the user answered "Something else" to the engine's
     "I work with ...", neutral words, with the user's own ID column title for the subject once it is pointed at.
     "or water tray" and "none sharing a tray or water" are the plant field's alone (`tray`: its holder is the pot;
     Daniel, 27 Nov 2026: "mice don't drink out of water trays"). */
  const NEUTRAL = { subject: 'one you measured', subjects: 'ones you measured', holder: 'container', holders: 'containers' };
  function fieldWords(pack, answers, idTitle) {
    const A = answers || {}, other = !pack || !pack.subject || (A.o_org && A.o_org.id === 'other');
    const W = other ? Object.assign({}, NEUTRAL) : { subject: pack.subject, subjects: pack.subjects || pack.subject, holder: pack.holder || NEUTRAL.holder, holders: pack.holders || NEUTRAL.holders };
    const own = other && idTitle ? norm(idTitle).replace(/\s*\([^()]*\)$/, '').toLowerCase() : '';
    if (own && own.length <= 40) { W.subject = own; W.subjects = /s$/.test(own) ? own : own + 's'; }
    const g = typeof A.o_given === 'string' ? norm(A.o_given) : '';
    return Object.assign(W, { Subject: cap(W.subject), Holder: cap(W.holder), neutral: other && !(own && own.length <= 40), tray: !other && pack.holder === 'pot', given: g, givens: g ? g.toLowerCase() + 's' : '' });
  }
  /* The read-back confirmed (C17 Yes): the field's own words for one unit go into the project's plan when it has none
     of its own, so the Result page, the figure and the report say "plants", never "subjects" or "units" (job
     field-words, fault 8 of docs/jobs/trial-walk/FAULTS.md, 3 Dec 2026). The fields are the ones the question flow
     already writes (qflow.js planFields: subject, subjects); a sealed plan, or neutral words, are never written. */
  function keepWords(p, W) {
    const a = p && p.plan && p.plan.answers;
    if (!a || typeof a !== 'object' || p.plan.sealed || !W || W.neutral || a.subject || a.org || typeof W.subject !== 'string' || !W.subject) return false;
    a.subject = W.subject; a.subjects = W.subjects || W.subject;
    return true;
  }
  /* what was measured, in the user's own title ("weight"): the title of the measurement column (or its "what" in the
     title row); when the columns name different things, or none is named, the plain word "measurements" */
  function measureWord(t) {
    if (!t) return tr('measurements');
    const names = new Set(withRole(t, 'measure').map(c => { const m = (t.meta && t.meta.cols[c]) || {}, b = norm(X.parts(t, c).base || m.what || '').replace(/\s*\([^()]*\)$/, '').toLowerCase(); return b.length <= 40 ? b : ''; }));
    return names.size === 1 && [...names][0] ? [...names][0] : tr('measurements');
  }
  function words() {
    const about = TP().about(), t = root.TallyApp.table(), idc = t ? withRole(t, 'id')[0] : undefined;
    const dif = (TP().state().answers || {}).o_differs;
    const fw = fieldWords(about.pack && about.pack.words, TP().state().answers, idc !== undefined ? t.cols[idc].name : '');
    /* Read user-annotated "Each row is one" (info.one / info.many) from header labels so every sentence uses their own subject word (Daniel, 13 Dec 2026) */
    if (t && t.meta && Array.isArray(t.meta.cols)) {
      let ownOne = '', ownMany = '';
      for (let j = 0; j < t.meta.cols.length; j++) {
        const one = X.labelValue ? X.labelValue(t, j, 'one') : (t.meta.cols[j] && t.meta.cols[j].info && t.meta.cols[j].info.one) || '';
        if (one) {
          ownOne = norm(one);
          ownMany = norm((X.labelValue ? X.labelValue(t, j, 'many') : '') || (X.plural ? X.plural(ownOne) : ownOne + 's'));
          break;
        }
      }
      if (ownOne && ownOne.length <= 40) {
        fw.subject = ownOne;
        fw.subjects = ownMany || ownOne;
        fw.Subject = cap(ownOne);
        fw.neutral = false;
      }
    }
    return Object.assign(fw, { observed: !!(dif && dif.id === 'no'), pack: about.pack && typeof about.pack.id === 'string' ? about.pack.id : '', measure: measureWord(t), Ctrl: /Mac|iPhone|iPad/.test(root.navigator.platform || '') ? 'Cmd' : 'Ctrl' });
  }
  /* a change the user made by answering: one undo step, saved with the sheet */
  function edit(fn) {
    root.Grid.record('Label'); say(''); openCache = null;
    fn(root.TallyApp.table());
    try { engineInto(root.TallyApp.table(), facts()); } catch { /* the engine's part is added at the next answer */ }
    writing = true; try { root.TallyApp.changed(); root.TallyApp.columnsChanged(); } finally { writing = false; }
    root.Grid.render(true);
  }
  function order() { return steps(root.TallyApp.table(), colState().ans, facts()); }
  let lastDir = 1;   /* the way the questions were last moved through: the blank-cell card with no cell left to ask is passed in that way */
  function go(d) {
    lastDir = d < 0 ? -1 : 1;
    const o = order(), i = o.indexOf(colState().at) + d;
    fresh(); say('');
    const toEngine = () => {
      const at = firstEngine();
      /* every engine question was answered in the design: straight on to the rest (back: to the last of the first two) */
      if (!at) { if (d < 0) { const p0 = o.filter(x => PRE.includes(x)).pop(); if (p0) { setCol({ stage: 'pre', at: p0 }); root.Grid.render(true); return drawCols(); } return undefined; } return pastEngine(); }
      setCol({ stage: 'engine' }); jump(at); refresh(); root.Grid.render(true); };
    if (i < 0) return PRE.includes(o[0]) ? undefined : toEngine();
    if (i >= o.length) { setCol({ done: true }); writeLabels(); return setMode('test'); }                    /* the read-back was right: the tests */
    if (d < 0 && !PRE.includes(o[i + 1]) && PRE.includes(o[i])) return toEngine();                           /* back from the third: the engine's last question */
    if (d > 0 && !PRE.includes(o[i]) && PRE.includes(o[i - 1]) && !colState().eng) return toEngine();        /* after the second: the engine's questions */
    setCol({ stage: PRE.includes(o[i]) ? 'pre' : 'post' });
    if ((o[i] === 'C12' && d > 0) || o[i] === 'C26') setCol({ sets: [] });
    setCol({ at: o[i] }); writeLabels(); root.Grid.render(true); drawCols();   /* the labels follow each answer (the group column, once the ID column is settled) */
  }
  const note = (id, v) => setCol({ ans: Object.assign(colState().ans, { [id]: v }) });
  const answer = (id, v, fn) => { note(id, v); if (fn) edit(fn); go(1); };
  /* the answers checked against the labels (an Undo, a deleted column): the first question no longer settled is asked again */
  function settle() {
    const t = root.TallyApp.table(), st = colState(), k = check(t, st.ans, facts());
    /* the box of "Who took the measurements?" is open and the user typed the names in the title row instead: the
       title row has answered, and the panel goes on (never a box left behind what the title row says) */
    if (st.at === 'C28' && part === 'who' && titleRow(t).people.join('\u0000') !== whoWas && known(t, facts()).measurers === 'several') return go(1);
    if (JSON.stringify(k.ans) !== JSON.stringify(st.ans)) setCol({ ans: k.ans });
    if (k.drop && k.drop.length) { const a = Object.assign({}, st.auto); for (const x of k.drop) delete a[x]; setCol({ auto: a }); }
    if (!k.open) return;
    if (st.done) setCol({ done: false });
    const o = steps(t, k.ans, facts()), pre = PRE.includes(k.open);
    if (pre && st.stage !== 'pre') { fresh(); setCol({ stage: 'pre', at: k.open }); }
    else if (!pre && st.stage === 'post' && st.at && (!o.includes(st.at) || o.indexOf(k.open) < o.indexOf(st.at))) { fresh(); setCol({ at: k.open }); }
  }
  function toggleMeasure(c, add) {
    const t = root.TallyApp.table(), L = labelsOf(t);
    edit(() => { if (add && L.cols[c].role === 'measure') { L.cols[c] = { role: 'none' }; layout(t); } else setRole(t, c, 'measure', add); });
    drawCols();
  }
  function pickColumn(at, c, mod) {
    const t = root.TallyApp.table(), L = labelsOf(t); if (c >= t.cols.length || (L.cols[c].role === 'holder' && !L.cols[c].own)) return false;
    if (at === 'C1') { toggleMeasure(c, mod); return true; }
    if (at === 'C12') { let ok = false; edit(() => { ok = ownHolder(t, c); }); if (ok) go(1); return ok; }
    if (at === 'C26') { if (!['none', 'above'].includes(L.cols[c].role)) return false; let ok = false; edit(() => { ok = ownRoom(t, c); }); if (ok) { note('C26', 'column'); go(1); } return ok; }
    edit(() => setRole(t, c, 'id'));   /* C4: the clicked column is highlighted; Next goes on (preview v2, 5 Dec 2026) */
    root.Grid.render(true); drawCols();
    return true;
  }
  /* could a column be the IDs: not a measurement, a value in every row and no value twice; a sheet with none goes on from C4 without a click */
  function idCandidates(t) { const L = labelsOf(t), n = extent(t).rows; return t.cols.map((c, j) => j).filter(j => (L.cols[j] || {}).role !== 'measure' && (() => { const v = t.cols[j].cells.slice(0, n).map(x => norm(x ?? '')); return n > 0 && v.every(Boolean) && new Set(v).size === n; })()); }
  /* a row as the card names it: its ID once the ID column is known, else its row number */
  function rowName(t, r, q) { const idc = withRole(t, 'id')[0], v = idc !== undefined ? norm(t.cols[idc].cells[r] ?? '') : ''; return v || tr(q.row, { n: r + 1 }); }
  function toggleRow(r) { if (picks.has(r)) picks.delete(r); else picks.add(r); anchor = r; root.Grid.render(true); drawCols(); }
  /* a blank cell pointed at on the sheet: it and its row in the table are highlighted (preview v2, 5 Dec 2026) */
  function reasonOf(r, c) { highlight(r + ',' + c, true); }
  const rowsPicked = () => (own && cq && !cq.hidden ? ((['C12', 'C26'].includes(colState().at) && part !== 'column') || (colState().at === 'C15' && part !== 'why' && part !== 'remove') ? colState().at : '') : '');
  /* the empty cells without a reason, found once for all the cells drawn in one go */
  let openCache = null;
  const openBlanks = () => { if (!openCache) { openCache = new Set(blankCells(root.TallyApp.table(), true).map(x => x.join(','))); Promise.resolve().then(() => { openCache = null; }); } return openCache; };
  const isOpenBlank = (r, c) => openBlanks().has(r + ',' + c);
  /* Enter or Space in the sheet while a question asks to point at it (grid.js): the column or the row of the cell in
     use is picked, as a click on its title or its number is. -> true when the key was the panel's */
  function pickKey(r, c, shift) {
    if (!own || !cq || cq.hidden) return false;
    const at = colState().at, t = root.TallyApp.table();
    if (at === 'C1') return pickColumn(at, c, true);
    if (at === 'C4' || (['C12', 'C26'].includes(at) && part === 'column')) return pickColumn(at, c, false);
    if (rowsPicked()) {
      if (r >= extent(t).rows) return false;
      if (shift && anchor !== null) { for (const x of span(anchor, r)) picks.add(x); anchor = r; root.Grid.render(true); drawCols(); } else toggleRow(r);   /* Shift and Enter: from the last row chosen to this one, as Shift and a click */
      return true;
    }
    if (at === 'C13' && isOpenBlank(r, c)) { reasonOf(r, c); return true; }
    return false;
  }
  /* 03b: the reasons a cell can be blank, one cell at a time (Part B must-have 6); "type why" and "type it" open a box */
  /* by kind of sheet (polish, 5 Dec 2026; Daniel: "welfare end point - for a plant is probably wrong, you'll need to use vocabulary suitable
     for plants and also consider non living samples"): the welfare end point only where the subjects are animals. The kind is the
     sheet's word list (field pack); a sheet with none, or "Something else", gets the general reasons only. A reason saved before
     keeps its own words (the record is never rewritten). */
  const BLANK_END = [['finished', 'Finished early / reached endpoint'], ['lost', 'The measurement was lost'], ['removed', 'Removed (type why)'], ['other', 'Other (type it)'], ['unknown', 'I don\'t know']];
  const BLANK_KINDS = {
    animal: [['died', '{Subject} died'], ['endpoint', '{Subject} reached its welfare end point']].concat(BLANK_END),
    plant: [['died', '{Subject} died'], ['damaged', '{Subject} was damaged or diseased']].concat(BLANK_END),
    cells: [['failed', '{Subject} was contaminated or failed']].concat(BLANK_END),
    sample: [['spoiled', '{Subject} spoiled or was used up']].concat(BLANK_END),
    people: [['withdrew', '{Subject} withdrew']].concat(BLANK_END),
    other: [['died', 'Died / dropped out']].concat(BLANK_END),
  };
  const PACK_KIND = { mice: 'animal', flies: 'animal', silkworms: 'animal', plants: 'plant', cells: 'cells', chemistry: 'sample', physics: 'sample', 'silk-materials': 'sample', medicine: 'people', psychology: 'people', education: 'people', sports: 'people' };
  const blankWhys = W => BLANK_KINDS[(W && !W.neutral && PACK_KIND[W.pack]) || 'other'];
  /* a "Found dead" column (icluster; tally/QUESTIONS.md, 6 Dec 2026): an empty cell is a {subject} still alive at the end, or lost, both
     censored at the last check alive (handover.js intervalTimes); those two reasons come first */
  const FOUND_DEAD_WHY = [['alive_at_end', 'Still alive at the end'], ['lost_to_follow', 'Lost']];
  const whysFor = (W, t, c) => (labelsOf(t).cols[c] && labelsOf(t).cols[c].role === 'founddead' ? FOUND_DEAD_WHY.concat(BLANK_END.filter(x => x[0] !== 'lost')) : blankWhys(W));
  /* the reasons suggested as the user types: the kind's own, then the card's two general ones; each once (review, 5 Dec 2026) */
  const typedWhys = W => blankWhys(W).filter(x => !BLANK_END.includes(x)).map(x => x[1]).concat(['Not measured', 'Other']);
  /* the blank-cell card's choices, kept until Next (preview v2, 5 Dec 2026): by cell "r,c", { v: a value, k: a reason, text: the words typed for
     Removed or Other }; and the cell highlighted on the sheet and in the table */
  let pend = new Map(), hlKey = '', pendOf = { pid: null, t: null };   /* pendOf: the project and the table the choices were made on */
  const answered = key => { const v = pend.get(key) || {}; return !!norm(v.v || '') || (!!v.k && (!['removed', 'other'].includes(v.k) || !!norm(v.text || ''))); };
  const allSet = keys => keys.length > 0 && keys.every(answered);
  function nextOn() { const b = cq && cq.querySelector('.row [data-act="Next"]'), keys = [...cq.querySelectorAll('.rp-tbody .rp-cell')].map(e => e.dataset.cell); if (b) b.disabled = !allSet(keys); }
  /* a reason list: "Choose" is its prompt only, in grey italics while nothing is chosen, never a choice (Daniel, 5 Dec 2026: "Just say choose in
     gray and italics"; "one of the options is why is this cell blank, so that's wrong"); a choice is only kept until Next, so it is taken as it changes */
  function whyList(label, list, T, take, typedBox, value) {
    const { el } = root.UI;
    return el('select', { class: 'in rp-why1', 'aria-label': label, onkeydown: e => e.stopPropagation(),
      onchange: e => { const k = e.target.value; if (typedBox) { typedBox.hidden = !(k === 'removed' || k === 'other'); if (!typedBox.hidden) typedBox.focus(); } take(k); } },
      el('option', { value: '', text: T(CQ.C13.choose), disabled: true, hidden: true, selected: !value }), ...list.map(([k, w]) => el('option', { value: k, text: T(w), selected: value === k })));
  }
  /* highlight a blank cell on the sheet and its row in the table (preview v2: the cell name, a click on the sheet cell, or the row in use) */
  function highlight(key, scroll) {
    hlKey = key; if (!cq) return;
    for (const e of cq.querySelectorAll('.rp-tbody .rp-cell')) e.classList.toggle('rp-hl', e.dataset.cell === key);
    const row = cq.querySelector(`.rp-tbody .rp-cell[data-cell="${key}"]`); if (row && scroll) row.scrollIntoView({ block: 'nearest' });
    root.Grid.render(true);
  }
  /* one row per blank cell of the table (Daniel, 5 Dec 2026: "So it's A1"; "There's a tick box, an underlined, looks like hyperlinked D3 ... far too
     much"): the cell's sheet address as a plain button that highlights the cell and takes the keyboard to it, the value, the reason */
  function cellFix(t, r, c, W, T) {
    const BLANK_WHY = whysFor(W, t, c), key = r + ',' + c, got = pend.get(key) || {};
    const where = X.letter(c) + (r + 1), about = T('{address}, {id}, {column}', { address: where, id: rowName(t, r, CQ.C12), column: X.spoken(t, c) });
    const { el } = root.UI, set = o => { pend.set(key, Object.assign({}, pend.get(key) || {}, o)); nextOn(); };
    const box = el('input', { class: 'in rp-val', id: 'rp-v-' + r + '-' + c, inputmode: 'decimal', maxlength: '60', placeholder: T('Value'), value: got.v || '', 'aria-label': T('Value for {cell}', { cell: about }), onkeydown: e => e.stopPropagation(), oninput: e => set({ v: e.target.value }) });
    const typedWhy = el('input', { class: 'in rp-whytx', maxlength: '300', hidden: !(got.k === 'removed' || got.k === 'other'), value: got.text || '', 'aria-label': T('Reason for {cell}', { cell: about }), onkeydown: e => e.stopPropagation(), oninput: e => set({ text: e.target.value }) });
    const sel = whyList(T('Why is {address} blank?', { address: where }), BLANK_WHY, T, k => set({ k }), typedWhy, got.k);
    const goTo = el('button', { type: 'button', class: 'rp-at', text: where, 'aria-label': T('Go to {cell}', { cell: about }), title: T('Go to cell'),
      onclick: () => { highlight(key); if (root.Grid.goTo) root.Grid.goTo(r, c); else root.Grid.select(r, c, r, c); root.Grid.focus(); } });
    const copyDown = el('button', {
      type: 'button',
      class: 'rp-cpdn',
      title: T('Copy this reason to blank rows below'),
      'aria-label': T('Copy reason down from {address}', { address: where }),
      text: '\u2193',
      onclick: () => {
        const cur = pend.get(key) || {};
        if (!cur.k) return;
        const allRows = [...cq.querySelectorAll('.rp-tbody .rp-cell')];
        const idx = allRows.findIndex(el0 => el0.dataset.cell === key);
        if (idx < 0) return;
        for (let i = idx + 1; i < allRows.length; i++) {
          const rowEl = allRows[i], k2 = rowEl.dataset.cell;
          const prev = pend.get(k2) || {};
          if (norm(prev.v || '')) continue;
          pend.set(k2, Object.assign({}, prev, { k: cur.k, text: cur.text || '' }));
          const s2 = rowEl.querySelector('.rp-why1');
          const tx2 = rowEl.querySelector('.rp-whytx');
          if (s2) s2.value = cur.k;
          if (tx2) { tx2.hidden = !(cur.k === 'removed' || cur.k === 'other'); tx2.value = cur.text || ''; }
        }
        nextOn();
      },
    });
    return el('div', { class: 'rp-cell' + (hlKey === key ? ' rp-hl' : ''), role: 'row', 'data-cell': key, onfocusin: () => { if (hlKey !== key) highlight(key); } }, goTo, box, el('div', { class: 'rp-whyg' }, sel, copyDown), typedWhy);
  }
  /* the figure's labels card (C18; preview v4, 6 Dec 2026): the options at the top (the title-row fields in the legend, the title, the axis
     titles, the groups) and a small figure at the bottom that follows them as they change; no title on the figure: the title is the legend's
     first sentence, as in the approved figures (round20 G-1). The figure is drawn from the first measurement: dots, mean and 95% CI beside them. */
  function figCard(t, W, T) {
    const { el } = root.UI, q = CQ.C18, NSV = 'http://www.w3.org/2000/svg';
    const sv = (tag, a, txt) => { const n = root.document.createElementNS(NSV, tag); for (const [k, v] of Object.entries(a || {})) n.setAttribute(k, String(v)); if (txt !== undefined) n.textContent = txt; return n; };
    const measCols = withRole(t, 'measure');
    const mj = measCols[0], gj = withRole(t, 'given')[0] === undefined ? -1 : withRole(t, 'given')[0], n = extent(t).rows;
    const isMultiTime = measCols.length >= 3;
    const bare = s => String(s || '').replace(/\s*\([^()]*\)\s*$/, '').trim();
    const mName = mj === undefined ? '' : bare(X.title(t, mj)[0]), unit = mj === undefined || !root.TallyNames ? '' : root.TallyNames.unitOf(t, mj);
    const keys = ['species', 'strain', 'started', 'kept', 'by'], cols = withRole(t, 'measure').concat(t.cols.map((_, j) => j));
    const val = k => { for (const j of cols) { const v = X.label(t, j, k).text; if (v) return v; } return ''; };
    const have = keys.filter(k => val(k));
    const groupsOf = () => { const g = []; if (gj < 0) return g; for (let r = 0; r < n; r++) { const v = norm(t.cols[gj].cells[r] ?? ''); if (v && !g.includes(v)) g.push(v); } return g; };
    const raw = groupsOf();
    const shown = v => {
      const s0 = root.TallyNames && gj >= 0 ? root.TallyNames.group(t, gj, v, '') : v;
      /* Title-case plain lowercase words like "female" -> "Female" for clean figure labels */
      return /^[a-z][a-z\s-]{1,30}$/.test(s0) ? s0.charAt(0).toUpperCase() + s0.slice(1) : s0;
    };
    const given = gj >= 0 ? bare(X.title(t, gj)[0]) : '';
    const shortU = u => { const m = /\(([^()]+)\)\s*$/.exec(String(u || '')); return m ? m[1].trim() : String(u || '').trim(); };
    const yBase = mj === undefined ? '' : (root.TallyNames ? root.TallyNames.nameOf(t, mj) : X.spoken(t, mj));
    const yUnit = shortU(unit);
    const yClean = yBase && yUnit && !/\([^()]+\)\s*$/.test(yBase) ? yBase + ' (' + yUnit + ')' : yBase;
    const s = { title: T(given ? q.defTitle : q.defTitleOne, { measure: mName, given }), x: given, y: yClean,
      groups: raw.map(shown).join(', '), legend: have.filter(k => k === 'species' || k === 'strain'), gcol: gj };
    const vals = r => { const x = Number(String(t.cols[mj].cells[r] ?? '').trim()); return Number.isFinite(x) && String(t.cols[mj].cells[r] ?? '').trim() !== '' ? x : null; };
    const data = raw.length ? raw.map(g => { const v = []; for (let r = 0; r < n; r++) if (norm(t.cols[gj].cells[r] ?? '') === g) { const x = vals(r); if (x !== null) v.push(x); } return v; }) : [mj === undefined ? [] : Array.from({ length: n }, (_, r) => vals(r)).filter(x => x !== null)];
    const svg = sv('svg', { viewBox: '0 0 330 230', role: 'img', 'aria-label': T('A small figure with its labels') });
    const legend = el('p', { class: 'rp-legend' });
    const tq = k => [12.71, 4.30, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.20, 2.18, 2.16, 2.14, 2.13, 2.12, 2.11, 2.10, 2.09, 2.09][k - 1] || 1.96;   /* t, two-sided 95%, by degrees of freedom */
    const paint = () => {
      svg.replaceChildren();
      if (isMultiTime) {
        const names = s.groups.split(',').map(x => x.trim());
        const grpLists = raw.length
          ? raw.map((g, gi) => ({ name: names[gi] || shown(g), rows: Array.from({ length: n }, (_, r) => r).filter(r => norm(t.cols[gj].cells[r] ?? '') === g) }))
          : [{ name: s.y || T('All'), rows: Array.from({ length: n }, (_, r) => r) }];
        const C = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9'];
        const series = grpLists.map((g, gi) => {
          const pts = measCols.map((colJ, ci) => {
            const vs = g.rows.map(r => {
              const mk = X && X.mark ? X.mark(t, r, colJ) : null;
              if (mk && (mk.kind === 'out' || mk.kind === 'died')) return null;
              const rawV = String(t.cols[colJ].cells[r] ?? '').trim();
              const xv = Number(rawV);
              return rawV !== '' && Number.isFinite(xv) ? xv : null;
            }).filter(x => x !== null);
            if (!vs.length) return null;
            const m = vs.reduce((a, b) => a + b, 0) / vs.length;
            const sd = vs.length > 1 ? Math.sqrt(vs.reduce((a, b) => a + (b - m) * (b - m), 0) / (vs.length - 1)) : 0;
            const half = vs.length > 1 ? tq(vs.length - 1) * sd / Math.sqrt(vs.length) : 0;
            return { ci, m, lo: m - half, hi: m + half, n: vs.length };
          }).filter(Boolean);
          return { name: g.name, col: C[gi % C.length], pts };
        }).filter(sr => sr.pts.length > 0);
        const allY = series.flatMap(sr => sr.pts.flatMap(p => [p.lo, p.hi]));
        const lo0 = allY.length ? Math.min(...allY) : 0, hi0 = allY.length ? Math.max(...allY) : 1;
        const span = allY.length ? (hi0 - lo0 || Math.abs(hi0) || 1) : 1;
        const step = Math.pow(10, Math.floor(Math.log10(span / 3))) * ([1, 2, 5, 10].find(m => span / (Math.pow(10, Math.floor(Math.log10(span / 3))) * m) <= 4) || 10);
        const lo = allY.length ? Math.floor((lo0 - span * 0.06) / step) * step : 0, hi = allY.length ? Math.ceil((hi0 + span * 0.06) / step) * step : 1;
        const X0 = 56, X1 = 316, Y0 = 176, Y1 = series.length > 1 ? 30 : 20;
        const xOf = ci => X0 + (measCols.length === 1 ? (X1 - X0) / 2 : (ci / (measCols.length - 1)) * (X1 - X0));
        const yOf = v => Y0 - (v - lo) / (hi - lo || 1) * (Y0 - Y1);
        svg.append(sv('line', { x1: X0, y1: Y1 - 4, x2: X0, y2: Y0, stroke: '#1d2b3a' }), sv('line', { x1: X0, y1: Y0, x2: X1, y2: Y0, stroke: '#1d2b3a' }));
        for (let v = lo; v <= hi + step / 2; v += step) {
          const y = yOf(v);
          svg.append(sv('line', { x1: X0 - 4, y1: y, x2: X0, y2: y, stroke: '#1d2b3a' }), sv('text', { x: X0 - 7, y: y + 3.5, 'text-anchor': 'end', 'font-size': 10, fill: '#1d2b3a' }, String(+v.toFixed(6))));
        }
        series.forEach((sr, gi) => {
          const dx = series.length > 1 ? (gi - (series.length - 1) / 2) * 3 : 0;
          if (sr.pts.length >= 2) {
            svg.append(sv('path', { d: sr.pts.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.ci) + dx} ${yOf(p.m)}`).join(''), fill: 'none', stroke: sr.col, 'stroke-width': 2 }));
          }
          sr.pts.forEach(p => {
            if (p.hi > p.lo) svg.append(sv('line', { x1: xOf(p.ci) + dx, y1: yOf(p.hi), x2: xOf(p.ci) + dx, y2: yOf(p.lo), stroke: sr.col, 'stroke-width': 1.2 }));
            svg.append(sv('circle', { cx: xOf(p.ci) + dx, cy: yOf(p.m), r: 3, fill: sr.col }));
          });
        });
        if (series.length > 1) {
          let lx = X0;
          series.forEach(sr => {
            svg.append(sv('circle', { cx: lx + 4, cy: 14, r: 3, fill: sr.col }), sv('text', { x: lx + 11, y: 18, 'font-size': 10, 'font-weight': 700, fill: '#1d2b3a' }, sr.name));
            lx += 24 + sr.name.length * 6.5;
          });
        }
        const xStep = measCols.length > 6 ? Math.ceil(measCols.length / 5) : 1;
        measCols.forEach((colJ, ci) => {
          if (ci % xStep !== 0 && ci !== measCols.length - 1) return;
          svg.append(sv('text', { x: xOf(ci), y: Y0 + 15, 'text-anchor': 'middle', 'font-size': 9.5, fill: '#1d2b3a' }, bare(X.title(t, colJ)[0]).slice(0, 10)));
        });
        svg.append(sv('text', { x: (X0 + X1) / 2, y: 222, 'text-anchor': 'middle', 'font-size': 11, fill: '#1d2b3a' }, s.x || T('Timepoint')), sv('text', { transform: 'translate(18 98) rotate(-90)', 'text-anchor': 'middle', 'font-size': 11, fill: '#1d2b3a' }, s.y));
        const said = kk => { const v = val(kk); return q.said[kk] ? T(q.said[kk], { v }) : v; }, parts = keys.filter(kk => s.legend.includes(kk) && val(kk)).map(said);
        const head = T(q.legend, { title: s.title, fields: parts.length ? ' (' + parts.join(', ') + ')' : '' });
        legend.replaceChildren(el('b', { text: head }), ' ' + T('Points show mean and 95% CI across {k} timepoints.', { k: measCols.length }));
        return;
      }
      const names = s.groups.split(',').map(x => x.trim()), all = data.flat(), lo0 = Math.min(...all), hi0 = Math.max(...all);
      const span = all.length ? (hi0 - lo0 || Math.abs(hi0) || 1) : 1, step = Math.pow(10, Math.floor(Math.log10(span / 3))) * ([1, 2, 5, 10].find(m => span / (Math.pow(10, Math.floor(Math.log10(span / 3))) * m) <= 4) || 10);
      const lo = all.length ? Math.floor((lo0 - span * 0.05) / step) * step : 0, hi = all.length ? Math.ceil((hi0 + span * 0.05) / step) * step : 1;
      const X0 = 62, X1 = 316, Y0 = 176, Y1 = 20,   /* no key above: the groups are named under the axis and coloured (Daniel 6 Dec) */ yOf = v => Y0 - (v - lo) / (hi - lo || 1) * (Y0 - Y1), k = data.length, w = (X1 - X0) / k;
      const C = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9'];
      svg.append(sv('line', { x1: X0, y1: Y1 - 4, x2: X0, y2: Y0, stroke: '#1d2b3a' }), sv('line', { x1: X0, y1: Y0, x2: X1, y2: Y0, stroke: '#1d2b3a' }));
      for (let v = lo; v <= hi + step / 2; v += step) { const y = yOf(v), lab = +v.toFixed(6); svg.append(sv('line', { x1: X0 - 4, y1: y, x2: X0, y2: y, stroke: '#1d2b3a' }), sv('text', { x: X0 - 7, y: y + 3.5, 'text-anchor': 'end', 'font-size': 10, fill: '#1d2b3a' }, String(lab))); }
      data.forEach((v, i) => {
        const cx = X0 + w * (i + 0.5), col = C[i % C.length];
        v.forEach((x, j) => svg.append(sv('circle', { class: 'dot', cx: cx - 12 + (j % 4) * 6, cy: yOf(x), r: 3, fill: col })));
        if (v.length > 1) { const m = v.reduce((a, b) => a + b) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / (v.length - 1)), h = tq(v.length - 1) * sd / Math.sqrt(v.length);
          svg.append(sv('path', { d: `M${cx + 14} ${yOf(m + h)} h4 V${yOf(m - h)} h-4 M${cx + 18} ${yOf(m)} h4`, fill: 'none', stroke: '#1d2b3a', 'stroke-width': 1.2 })); }
        if (k > 1) svg.append(sv('text', { x: cx, y: Y0 + 16, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#1d2b3a' }, names[i] || ''));
      });
      svg.append(sv('text', { x: (X0 + X1) / 2, y: 222, 'text-anchor': 'middle', 'font-size': 11, fill: '#1d2b3a' }, s.x), sv('text', { transform: 'translate(20 98) rotate(-90)', 'text-anchor': 'middle', 'font-size': 11, fill: '#1d2b3a' }, s.y));
      /* the legend: the title as its first sentence, the chosen fields after it in brackets */
      const said = kk => { const v = val(kk); return q.said[kk] ? T(q.said[kk], { v }) : v; }, parts = keys.filter(kk => s.legend.includes(kk) && val(kk)).map(said);
      const head = T(q.legend, { title: s.title, fields: parts.length ? ' (' + parts.join(', ') + ')' : '' });
      const ns = [...new Set(data.map(v => v.length))], nWord = ns.length === 1 ? String(ns[0]) + (k > 1 ? ' ' + T('per group') : '') : data.map((v, i) => (names[i] || '') + ' n = ' + v.length).join(', ');
      const SP = root.TallySpecies, sp = s.legend.includes('species') ? val('species') : '', at2 = sp && SP && SP.isLatin && SP.isLatin(sp) ? head.indexOf(sp) : -1;
      const b = at2 < 0 ? el('b', { text: head }) : el('b', {}, head.slice(0, at2), el('i', { text: sp }), head.slice(at2 + sp.length));
      legend.replaceChildren(b, ' ' + (ns.length === 1 ? T(q.dots, { subject: W.subject || T('row'), n: nWord }) : T(q.dotsMixed, { subject: W.subject || T('row'), n: nWord })) + ' ' + T(q.bracket));
    };
    const input = (id, label, key) => el('div', { class: 'rp-frow' }, el('label', { for: id, text: T(label) }), el('input', { class: 'in', id, maxlength: '200', value: s[key], onkeydown: e => e.stopPropagation(), oninput: e => { s[key] = e.target.value; paint(); } }));
    const chip = kk => { const c = el('span', { class: 'rp-chip' + (s.legend.includes(kk) ? ' on' : ''), role: 'checkbox', tabindex: '0', 'aria-checked': String(s.legend.includes(kk)), text: T(q.names[kk]) });
      const flip = () => { if (s.legend.includes(kk)) s.legend = s.legend.filter(x => x !== kk); else s.legend = keys.filter(x => x === kk || s.legend.includes(x)); c.classList.toggle('on', s.legend.includes(kk)); c.setAttribute('aria-checked', String(s.legend.includes(kk))); paint(); };
      c.addEventListener('click', flip); c.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } }); return c; };
    const box = el('div', { class: 'rp-figcard' },
      have.length ? el('div', { class: 'rp-frow' }, el('span', { class: 'rp-fk', text: T(q.fields) }), el('div', { class: 'rp-chips', role: 'group', 'aria-label': T(q.fields) }, have.map(chip))) : null,
      input('rp-ft', q.title, 'title'), input('rp-fx', q.x, 'x'), input('rp-fy', q.y, 'y'), raw.length ? input('rp-fg', q.groups, 'groups') : null,
      el('div', { class: 'rp-fig' }, svg, legend));
    paint();
    return { box, state: () => ({ title: s.title.trim(), x: s.x.trim(), y: s.y.trim(), legend: s.legend.slice(), gcol: gj, renames: raw.map((v, i) => [v, (s.groups.split(',')[i] || '').trim()]).filter(([v, nn]) => nn && nn !== shown(v)) }) };
  }
  function drawCols() {
    try { return drawColsIn(); } finally { markFocus(); }
  }
  function drawColsIn() {
    const { el } = root.UI, t = root.TallyApp.table(), st = colState(), o = order(), W = words(), T = (x, v) => tr(x, Object.assign({}, W, v || {}));
    let at = st.at; if (!o.includes(at) || (st.stage === 'post' && PRE.includes(at)) || (st.stage === 'pre' && !PRE.includes(at))) { at = st.stage === 'post' ? o.find(x => !PRE.includes(x)) : o[0]; setCol({ at }); }
    const L = labelsOf(t), q = QS[at], kids = [];
    /* an answer: a box; `check` makes it one of several that can hold at once, with its tick drawn (never colour alone) */
    const ans = (label, on, fn, check) => el('div', { class: 'ans' + (on ? ' on' : '') + (check ? ' chk' : ''), role: check ? 'checkbox' : 'button', 'aria-checked': check ? String(!!on) : null, tabindex: '0', 'data-opt': label[0], text: T(label[1]), onclick: fn, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } } });
    const choices = (list2, fn) => el('div', { class: 'answers' }, list2.map(a => ans(a, st.ans[at] === a[0], () => fn(a[0]))));
    const btn = (label, fn, cls, off, v) => el('button', { type: 'button', class: 'btn ' + (cls || ''), 'data-act': label, disabled: !!off, text: T(label, v), onclick: fn });
    const first = o.indexOf(at) === 0 && PRE.includes(at);   /* nothing before the first question */
    /* On the first guided step, Back cleanly closes Help me choose back to the datasheet instead of doing nothing */
    const row = (back, ...more) => {
      const canClose = !back && first && root.TallyQuick && root.TallyQuick.guide;
      const b = btn(canClose ? 'Close' : 'Back', back || (canClose ? () => root.TallyQuick.guide(false) : () => go(-1)), 'ghost', !back && first && !canClose);
      if (!back && first && !canClose) b.hidden = true;
      return el('div', { class: 'row' }, b, el('span', { class: 'grow' }), ...more);
    };
    const count = n => el('p', { class: 'rp-count', role: 'status', text: n ? T(pick(q.count, n), { n }) : '' });
    const taken = (text, fn) => el('div', { class: 'rp-item' }, el('span', { text }), btn(q.back, fn, 'small'));
    /* typed, with suggestions as the user types (a list the browser offers) */
    const typed = (id, label, opts) => { const inp = el('input', { class: 'in', id, list: id + '-list', maxlength: '300', 'aria-label': T(label), value: reason, oninput: () => { reason = inp.value.trim(); const b = cq.querySelector('[data-act="Next"]'); if (b) { b.disabled = !ready(); if (nextText) b.textContent = nextText(); } } }); return [inp, el('datalist', { id: id + '-list' }, opts.map(x => el('option', { value: T(x) })))]; };
    let lines = [T(W.neutral && q.neutral ? q.neutral : q.text)].concat(q.eg ? [T(q.eg)] : []), foot = row(), tip = q.tip || '', ready = () => true, nextText = null;
    if (at === 'C1') {
      const meas = withRole(t, 'measure');
      /* "All of them": the columns of numbers only; a column of words (the groups, the IDs) or a code written as numbers (Batch 1, 2) is never a
         measurement, so the groups stay to be found (Daniel, 8 Dec 2026: "Looks right" ended at "Mark a group column and a measurement column") */
      kids.push(el('div', { class: 'answers' }, ans(['all', q.all], false, () => { edit(() => { const n = extent(t).rows; t.cols.forEach((c, j) => { if (isNumCol(t, j, n) && !factorLike(t, j, n) && ['none', 'measure'].includes(L.cols[j].role)) setRole(t, j, 'measure', true); }); }); drawCols(); })), count(meas.length));
      foot = row(null, btn(q.done, () => go(1), 'primary', !meas.length));
    } else if (at === 'C2') {
      const meas = withRole(t, 'measure'), nod = st.ans.C2 === 'no' ? null : nodLines(t);
      if (nod) {
        lines = nod;
        kids.push(el('div', { class: 'answers' }, q.yesno.map(a => ans(a, st.ans.C2 === a[0] && a[0] === 'yes', () => { if (a[0] === 'yes') return answer('C2', 'yes', () => setDiffers(t, ['when'])); note('C2', 'no'); edit(() => setDiffers(t, [])); drawCols(); }))));
      } else {
        lines = [T(q.text, { Column1: X.spoken(t, meas[0]), Column2: X.spoken(t, meas[1]) })];
        const all = L.sheet.differsAll || (L.sheet.differs ? [L.sheet.differs] : []);
        kids.push(el('div', { class: 'answers', role: 'group' }, q.answers.map(a => ans(a, all.includes(a[0]), () => { edit(() => setDiffers(t, all.includes(a[0]) ? all.filter(x => x !== a[0]) : all.concat(a[0]))); drawCols(); }, true))));
        foot = row(overTime(t) ? () => { note('C2', ''); drawCols(); } : null, btn(q.done, () => { if (st.ans.C2 !== 'no') note('C2', 'asked'); go(1); }, 'primary', !all.length));
      }
    } else if (at === 'C11') {
      lines = [T(W.tray ? q.tray : q.text)];
      kids.push(choices(q.answers, id => answer('C11', id, id === 'no' ? () => { dropHolders(t); L.sheet.together = false; delete L.sheet.reached; } : null)));
      const diag = el('div', { class: 'rp-diag', 'aria-hidden': 'true' });
      diag.innerHTML = `<svg viewBox="0 0 360 128" width="100%" height="128">
        <rect x="4" y="6" width="166" height="116" rx="8" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.2"/>
        <text x="87" y="24" text-anchor="middle" font-size="11.5" font-weight="600" fill="#1d2b3a">No: 1 per container</text>
        <rect x="20" y="38" width="26" height="44" rx="5" fill="#fff" stroke="#0072B2" stroke-width="1.5"/>
        <circle cx="33" cy="60" r="4.5" fill="#0072B2"/>
        <rect x="56" y="38" width="26" height="44" rx="5" fill="#fff" stroke="#0072B2" stroke-width="1.5"/>
        <circle cx="69" cy="60" r="4.5" fill="#0072B2"/>
        <rect x="92" y="38" width="26" height="44" rx="5" fill="#fff" stroke="#0072B2" stroke-width="1.5"/>
        <circle cx="105" cy="60" r="4.5" fill="#0072B2"/>
        <rect x="128" y="38" width="26" height="44" rx="5" fill="#fff" stroke="#0072B2" stroke-width="1.5"/>
        <circle cx="141" cy="60" r="4.5" fill="#0072B2"/>
        <text x="87" y="102" text-anchor="middle" font-size="10.5" fill="#5b6775">Each individual is independent</text>
        <text x="87" y="115" text-anchor="middle" font-size="10.5" font-weight="600" fill="#0072B2">(4 independent units)</text>
        <rect x="190" y="6" width="166" height="116" rx="8" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.2"/>
        <text x="273" y="24" text-anchor="middle" font-size="11.5" font-weight="600" fill="#1d2b3a">Yes: shared containers</text>
        <rect x="210" y="38" width="54" height="44" rx="6" fill="#fff" stroke="#D55E00" stroke-width="1.6"/>
        <circle cx="226" cy="52" r="4" fill="#D55E00"/><circle cx="246" cy="52" r="4" fill="#D55E00"/>
        <circle cx="226" cy="68" r="4" fill="#D55E00"/><circle cx="246" cy="68" r="4" fill="#D55E00"/>
        <rect x="282" y="38" width="54" height="44" rx="6" fill="#fff" stroke="#009E73" stroke-width="1.6"/>
        <circle cx="298" cy="52" r="4" fill="#009E73"/><circle cx="318" cy="52" r="4" fill="#009E73"/>
        <circle cx="298" cy="68" r="4" fill="#009E73"/><circle cx="318" cy="68" r="4" fill="#009E73"/>
        <text x="273" y="102" text-anchor="middle" font-size="10.5" fill="#5b6775">e.g. 10 flies per tube, 5 tubes</text>
        <text x="273" y="115" text-anchor="middle" font-size="10.5" font-weight="600" fill="#D55E00">(Each container counts as 1 unit)</text>
      </svg>`;
      kids.push(diag);
    } else if (at === 'C20' && part === 'fill') {
      /* "Yes": the title row takes the dates, column by column; nothing is highlighted for the panel */
      lines = [T(q.fill)];
      foot = row(() => { part = ''; drawCols(); }, btn(q.next, () => go(1), 'primary'));
    } else if (at === 'C20') {
      kids.push(choices(q.answers, id => { note(at, id); writeLabels(); if (id === 'yes') { part = 'fill'; drawCols(); } else go(1); }));
    } else if (at === 'C28' && part === 'who') {
      /* "No": who, in one box that starts from the names the title row already holds; two people or more to go on */
      lines = [T(q.who), T(q.whoEg)]; ready = () => peopleOf(reason).length > 1;
      const inp = el('input', { class: 'in', id: 'rp-who', maxlength: '300', autocomplete: 'off', 'aria-label': T(q.who), value: reason, oninput: () => { reason = inp.value; const b = cq.querySelector('[data-act="Next"]'); if (b) b.disabled = !ready(); } });
      kids.push(inp);
      foot = row(() => { part = ''; reason = ''; drawCols(); }, btn(q.next, () => { const who = peopleOf(reason); if (who.length < 2) return; if (peopleCols(t, who).length) edit(x => setPeople(x, who)); go(1); }, 'primary', !ready()));
    } else if (at === 'C28') {
      kids.push(choices(q.answers, id => { note(at, id); writeLabels(); if (id === 'yes') { part = 'who'; whoWas = titleRow(t).people.join('\u0000'); reason = peopleOf(titleRow(t).people.join(', ')).join(', '); drawCols(); } else go(1); }));
    } else if (at === 'C31') {
      /* one column at a time: the first not answered, else the last; the answer is kept in the column's label */
      const js = allowCols(t, facts()), open = js.filter(j => st.ans['C31:' + j] === undefined && L.cols[j].compare !== 'allow'), j = open.length ? open[0] : js[js.length - 1];
      const cur = L.cols[j] && L.cols[j].compare === 'allow' ? 'allow' : st.ans['C31:' + j];
      lines = [T(q.text, { Column: X.spoken(t, j) })];
      kids.push(el('div', { class: 'answers' }, q.answers.map(a => ans(a, cur === a[0], () => {
        note('C31:' + j, a[0]); edit(x => { const Lx = labelsOf(x), c = Lx.cols[j]; if (!c) return; if (c.role === 'none') Lx.cols[j] = c = { role: 'kind' }; if (a[0] === 'allow') c.compare = 'allow'; else delete c.compare; });
        if (js.some(k => k !== j && st.ans['C31:' + k] === undefined && labelsOf(root.TallyApp.table()).cols[k].compare !== 'allow')) drawCols(); else go(1);
      }))));
    } else if (at === 'C32') {
      /* a score typed as words: lowest first, in one box that starts from the words in the order they come in the column */
      const all = scoreWords(t), x = all.find(y => !orderHas(L, y)) || all[all.length - 1];
      const listOf = v => String(v).split(',').map(w => w.trim().replace(/\s+/g, ' ')).filter(Boolean);
      const missing = v => x.words.filter(w => !listOf(v).some(o => o.toLowerCase() === w.toLowerCase()));
      if (part !== 'order' + x.j) { part = 'order' + x.j; reason = (Array.isArray(L.cols[x.j].order) ? L.cols[x.j].order : x.words).join(', '); }
      lines = [T(q.text, { Column: X.spoken(t, x.j) }), T(q.eg)];
      ready = () => !missing(reason).length && new Set(listOf(reason).map(w => w.toLowerCase())).size === listOf(reason).length;
      const say2 = el('p', { class: 'rp-count', role: 'status', text: missing(reason).length ? T(q.missing, { list: missing(reason).join(', ') }) : '' });
      const inp = el('input', { class: 'in', id: 'rp-order', maxlength: '600', autocomplete: 'off', 'aria-label': T(q.text, { Column: X.spoken(t, x.j) }), value: reason, onkeydown: e => e.stopPropagation(),
        oninput: () => { reason = inp.value; say2.textContent = missing(reason).length ? T(q.missing, { list: missing(reason).join(', ') }) : ''; const b = cq.querySelector('[data-act="Next"]'); if (b) b.disabled = !ready(); } });
      kids.push(inp, say2);
      foot = row(null, btn(q.next, () => { if (!ready()) return; const words = listOf(reason); edit(y => { const c = labelsOf(y).cols[x.j]; if (c) c.order = words; }); part = ''; reason = '';
        if (scoreWords(root.TallyApp.table()).some(y => !orderHas(labelsOf(root.TallyApp.table()), y))) drawCols(); else go(1); }, 'primary', !ready()));
    } else if (['C21', 'C22', 'C23', 'C24', 'C25', 'C27', 'C29', 'C30'].includes(at)) {
      if (at === 'C30') lines = [T(q.why), T(W.measure === tr('measurements') && q.textPlain ? q.textPlain : q.text)];
      if (at === 'C29') { const gc = withRole(t, 'given')[0]; lines = [T(q.text, { given: W.given || (gc !== undefined ? X.spoken(t, gc) : '') })]; }
      kids.push(choices(q.answers, id => answer(at, id, at === 'C21' && id === 'yes' && withRole(t, 'above').length ? () => dropRooms(t) : null)));
    } else if ((at === 'C12' || at === 'C26') && part === 'column') {
      lines = [T(q.columnText)]; tip = q.columnTip;
      foot = row(() => { part = ''; root.Grid.render(true); drawCols(); });
    } else if (at === 'C26') {
      /* room by room: the rows of a room are chosen on the sheet; the rows left over are the last room */
      const enough = picks.size >= 1, close = () => { if (enough) setCol({ sets: st.sets.concat([[...picks].sort((a, b) => a - b)]) }); picks = new Set(); anchor = null; };
      const marked = new Set(st.sets.flat().concat([...picks])), n = st.sets.length + (enough ? 1 : 0), ok = n >= 2 || (n === 1 && marked.size < extent(t).rows);
      kids.push(el('div', { class: 'rp-items' }, st.sets.map((s2, i) => taken(T(q.set, { k: i + 1, list: s2.map(r => rowName(t, r, q)).join(', ') }), () => { setCol({ sets: st.sets.filter((_, k) => k !== i) }); root.Grid.render(true); drawCols(); }))),
        el('p', { class: 'rp-count', role: 'status', text: picks.size ? T(q.set, { k: st.sets.length + 1, list: [...picks].sort((a, b) => a - b).map(r => rowName(t, r, q)).join(', ') }) : '' }),
        el('div', { class: 'answers' }, ans(['column', q.column], false, () => { fresh(); part = 'column'; root.Grid.render(true); drawCols(); })));
      foot = row(null, btn(q.next, () => { close(); root.Grid.render(true); drawCols(); }, '', !enough),
        btn(q.done, () => { close(); const sets = colState().sets; let made = -1; edit(() => { made = makeRooms(t, sets); }); if (made >= 0) { note('C26', 'marked'); go(1); } else drawCols(); }, 'primary', !ok));
    } else if (at === 'C12') {
      const enough = picks.size >= 2, close = () => { if (enough) setCol({ sets: st.sets.concat([[...picks].sort((a, b) => a - b)]) }); picks = new Set(); anchor = null; };
      kids.push(el('div', { class: 'rp-items' }, st.sets.map((s, i) => taken(T(q.set, { k: i + 1, list: s.map(r => rowName(t, r, q)).join(', ') }), () => { setCol({ sets: st.sets.filter((_, k) => k !== i) }); root.Grid.render(true); drawCols(); }))),
        /* the rows being chosen are said once, as the holder they will be */
        el('p', { class: 'rp-count', role: 'status', text: picks.size ? T(q.set, { k: st.sets.length + 1, list: [...picks].sort((a, b) => a - b).map(r => rowName(t, r, q)).join(', ') }) : '' }),
        el('div', { class: 'answers' }, ans(['column', q.column], false, () => { fresh(); part = 'column'; root.Grid.render(true); drawCols(); })));
      foot = row(null, btn(q.next, () => { close(); root.Grid.render(true); drawCols(); }, '', !enough),
        btn(q.done, () => { close(); const sets = colState().sets; edit(() => makeHolders(t, sets, W.holder)); go(1); }, 'primary', !(st.sets.length || enough)));
    } else if (at === 'C4') {
      tip = '';
      const idCols = withRole(t, 'id'), idOk = idCols.length > 0, cands = idCandidates(t), none = !idOk && !cands.length;
      if (!idOk && cands.length) {
        kids.push(el('div', { class: 'answers rp-idsug' }, ...cands.slice(0, 2).map(j => ans(['use:' + j, tr('Use "{col}" as the ID column', { col: X.spoken(t, j) })], false, () => { edit(() => setRole(t, j, 'id')); answer('C4', 'column'); }))));
      } else if (idOk) {
        kids.push(el('p', { class: 'rp-count', role: 'status', text: tr('ID column: {col}', { col: X.spoken(t, idCols[0]) }) }));
      }
      foot = row(null, btn(q.next, () => (withRole(root.TallyApp.table(), 'id').length ? answer('C4', 'column') : answer('C4', 'rows')), 'primary', !idOk && !none));
    } else if (at === 'C13') {
      /* one card (Daniel, 24 and 27 Nov): the empty cells listed here and tinted on the sheet; each needs a value or a reason before Next, and none
         can be left (Daniel, 5 Dec 2026: "They can't leave them"); "I don't know" is a reason, so it is never a dead end. One table, Cell | Value |
         Reason, with an All row whose reason (including typed custom reasons) sets every row; what is typed or chosen is kept until Next writes it all. */
      openCache = null;
      const open = blankCells(t, true), keys = open.map(x => x.join(',')); tip = '';
      /* what was typed or chosen belongs to this project's sheet only: another project or another table starts empty (code review, 5 Dec 2026) */
      if (pendOf.pid !== own.pid || pendOf.t !== t) { pend = new Map(); hlKey = ''; pendOf = { pid: own.pid, t }; }
      for (const k2 of [...pend.keys()]) if (!keys.includes(k2)) pend.delete(k2);
      if (!open.length) return go(lastDir);   /* every blank cell has its value or reason already: nothing to ask (preview v2: no Leave them) */
      lines = [T(open.length === 1 ? q.textOne : q.text, { k: open.length })];
      if (open.length) {
        const BLANK_WHY = open.every(x => (labelsOf(t).cols[x[1]] || {}).role === 'founddead') ? whysFor(W, t, open[0][1]) : blankWhys(W);
        let allKind = '';
        const applyAll = (k2, txt) => {
          for (const key of keys) {
            const prev = pend.get(key) || {};
            if (norm(prev.v || '')) continue;
            pend.set(key, Object.assign({}, prev, { k: k2 }, txt !== undefined ? { text: txt } : {}));
          }
          for (const rowEl of cq.querySelectorAll('.rp-tbody .rp-cell')) {
            const valIn = rowEl.querySelector('.rp-val');
            if (valIn && norm(valIn.value || '')) continue;
            const s2 = rowEl.querySelector('.rp-why1');
            const tx2 = rowEl.querySelector('.rp-whytx');
            if (s2) s2.value = k2;
            if (tx2) {
              tx2.hidden = !(k2 === 'removed' || k2 === 'other');
              if (txt !== undefined) tx2.value = txt;
            }
          }
          nextOn();
        };
        const allTx = el('input', {
          class: 'in rp-whytx rp-alltx',
          maxlength: '300',
          hidden: true,
          placeholder: T('Type reason to apply to all {k} cells…', { k: open.length }),
          'aria-label': T('Reason for all {k} cells', { k: open.length }),
          onkeydown: e => e.stopPropagation(),
          oninput: e => { if (allKind) applyAll(allKind, e.target.value); },
        });
        const all = open.length > 1 ? [el('div', { class: 'rp-tr rp-all', role: 'row' },
          el('span', { class: 'rp-allname', role: 'cell', text: T(q.all) }),
          el('span', { role: 'cell' }),
          whyList(T('Reason for all {k} cells', { k: open.length }), BLANK_WHY, T, k2 => {
            allKind = k2;
            const needTxt = k2 === 'removed' || k2 === 'other';
            allTx.hidden = !needTxt;
            applyAll(k2, needTxt ? allTx.value : '');
            if (needTxt) allTx.focus();
          }),
          allTx)] : [];
        kids.push(el('div', { class: 'answers rp-cells', role: 'table', 'aria-label': lines[0] },
          el('div', { class: 'rp-tr rp-thead', role: 'row' }, ...[q.cell, q.value, q.why].map(x => el('span', { role: 'columnheader', text: T(x) }))),
          ...all, el('div', { class: 'rp-tbody', role: 'rowgroup' }, ...open.map(([r, c]) => cellFix(t, r, c, W, T)))));
        const done = () => { const tt = root.TallyApp.table(), now = blankCells(tt, true), said = (k2, text) => (k2 === 'removed' ? T('Removed: {why}', { why: text }) : k2 === 'other' ? text : T((BLANK_WHY.find(x => x[0] === k2) || ['', k2])[1]));
          edit(x => { for (const [r, c] of now) { const v = pend.get(r + ',' + c) || {}; if (norm(v.v || '')) x.cols[c].cells[r] = D.stripBidiCell ? D.stripBidiCell(norm(v.v)) : norm(v.v); else if (v.k) setBlankWhy(x, [[r, c]], said(v.k, norm(v.text || '')), W); } });
          pend = new Map(); hlKey = ''; fresh(); if (blankCells(root.TallyApp.table(), true).length) { root.Grid.render(true); drawCols(); } else go(1); };
        foot = row(null, btn(q.next, done, 'primary', !allSet(keys)));
      }
    } else if (at === 'C14' || (at === 'C15' && part === '')) {
      const S = L.sheet, items = (S.flagged || []).map(x => [x, q.kept || CQ.C14.kept]).concat((S.left || []).filter(x => x.col === undefined).map(x => [x, CQ.C14.removed])).sort((a, b) => a[0].row - b[0].row);
      const listed = el('div', { class: 'rp-items' }, items.map(([x, words2]) => el('div', { class: 'rp-item' }, el('span', { text: T(at === 'C14' ? words2 : (S.flagged || []).includes(x) ? CQ.C14.kept : CQ.C14.removed, { id: rowName(t, x.row, CQ.C15), why: x.text || '' }) }), btn(CQ.C14.back, () => { edit(() => unflag(t, [x.row])); drawCols(); }, 'small'))));
      if (at === 'C14') kids.push(choices(q.answers, id => { fresh(); answer('C14', id); }), listed);
      else { ready = () => picks.size > 0; kids.push(count(picks.size), listed); foot = row(null, btn(q.next, () => { if (!picks.size) return; part = 'why'; root.Grid.render(true); drawCols(); }, 'primary', !picks.size)); }
    } else if (at === 'C15' && part === 'why') {
      lines = [T(q.why)]; tip = q.whyTip; ready = () => !!reason;
      kids.push(...typed('rp-why', q.why, q.reasons));
      foot = row(() => { part = ''; reason = ''; root.Grid.render(true); drawCols(); }, btn(q.next, () => { if (!reason) return; part = 'remove'; drawCols(); }, 'primary', !reason));
    } else if (at === 'C15') {
      const rows = [...picks].sort((a, b) => a - b), why = reason; tip = '';
      lines = [T(q.remove, { ids: list(rows.map(r => rowName(t, r, q)), T(q.and)) })];
      /* nothing is chosen in advance, and nothing leaves the analysis unless this "Yes, remove" is pressed */
      kids.push(el('div', { class: 'answers' }, (rows.length === 1 ? q.keep : q.keepMany).map(a => ans(a, false, () => { edit(() => flag(t, rows, why, a[0] === 'remove')); fresh(); go(1); }))));
      foot = row(() => { part = 'why'; drawCols(); });
    } else if (at === 'C18') {
      const f = figCard(t, W, T); lines = [T(q.text)]; tip = '';
      kids.push(f.box);
      foot = row(null, btn(q.ok, () => { const s = f.state(); edit(tt => { const m = X.ensure(tt); m.figure = { title: s.title, x: s.x, y: s.y, legend: s.legend }; if (root.TallyNames && s.gcol >= 0) s.renames.forEach(([v, n]) => root.TallyNames.setGroup(tt, s.gcol, v, n)); }); answer('C18', 'yes'); }, 'primary'));
    } else if (at === 'C17') {
      lines = readbackLines(t, W); tip = '';
      kids.push(choices(q.answers, id => { if (id === 'yes') { const pr = PR() && PR().project(); if (pr && keepWords(pr, W)) PR().save(); return answer('C17', 'yes'); } fresh(); setCol({ ans: Object.assign(colState().ans, { C17: 'no' }), at: o[0], stage: PRE.includes(o[0]) ? 'pre' : 'post' }); root.Grid.render(true); refresh(); }));
    }
    /* the blank-cell list drawn again (a tick, a reason taken) keeps where it was scrolled to and the tick in use */
    const was = cq.dataset.card + '|' + cq.dataset.part;
    const oldList = cq.querySelector('.rp-cells'), listTop = oldList ? oldList.scrollTop : 0;
    cq.dataset.card = at; cq.dataset.part = part;
    /* the question (each of its sentences on a line of its own), a gap, the answers, each apart; one text size */
    cq.replaceChildren(el('div', { class: 'fade' }, el('h1', {}, lines.flatMap((x, i) => (i ? [' '] : []).concat(el('span', { class: 'rp-line', text: x })))), ...kids, foot));
    /* a question about columns, newly open: the column open in the title rows whole in view, beside the gutter (fix round, 5 Dec 2026) */
    if (was !== at + '|' + part && colsAsked() && root.Grid.showOpen) root.Grid.showOpen();
    /* the blank-cell card, newly open: its first cell whole in view with its column's title (fix round 2, 5 Dec 2026) */
    if (was !== at + '|' + part && at === 'C13' && root.Grid.showCell) { const first = blankCells(t, true)[0]; if (first) root.Grid.showCell(first[0], first[1]); }
    if (at === 'C13' && oldList) { const l = cq.querySelector('.rp-cells'); if (l) l.scrollTop = listTop; }
    tipEl.textContent = tip ? T(tip) : ''; tipEl.hidden = !tip;
    drawSum();
  }
  /* pointing at the sheet while a question asks for it: a column's title, rows by their numbers, empty cells */
  function rowAt(e) {
    const g = e.target.closest && e.target.closest('.grow'); if (!g || g.classList.contains('ghost')) return null;
    const r = Number(g.getAttribute('aria-rowindex')) - 2; return r >= 0 && r < extent(root.TallyApp.table()).rows ? r : null;
  }
  const span = (a, b) => { const s = []; for (let r = Math.min(a, b); r <= Math.max(a, b); r++) s.push(r); return s; };
  let adding = true;
  /* Only intercept clicks or draw guided highlights when the guided panel is actually visible (body.qguide when TallyQuick is active) */
  const panelShown = () => !doc || !root.TallyQuick || doc.body.classList.contains('qguide');
  /* Is the question on view asking the user to point at columns? -> its id, or ''. A click on a column's title
     answers it (pickTitle), and so does a click in a closed column's label cells (labels.js; scope page Q143 c). */
  function colsAsked() {
    if (!panelShown() || !own || !cq || cq.hidden) return '';
    const at = colState().at;
    return ['C1', 'C4'].includes(at) || (['C12', 'C26'].includes(at) && part === 'column') ? at : '';
  }
  function pickTitle(c, mod) { const at = colsAsked(); return at ? pickColumn(at, c, !!mod) : false; }
  function sheetDown(e) {
    if (!panelShown() || !own || !cq || cq.hidden || e.button !== 0) return;
    const at = colState().at, h = e.target.closest('.gh[data-c]'), mod = e.ctrlKey || e.metaKey;
    if (h && !e.target.closest('.rz') && colsAsked()) { e.preventDefault(); e.stopPropagation(); return pickTitle(+h.dataset.c, mod); }
    const r = rowAt(e); if (r === null) return;
    if (at === 'C13') {
      const cell = e.target.closest('.gc[data-c]'), c = cell ? Number(cell.dataset.c) : -1;
      if (c >= 0 && isOpenBlank(r, c)) { e.preventDefault(); e.stopPropagation(); reasonOf(r, c); }
      return;
    }
    if (!rowsPicked()) return;
    e.preventDefault(); e.stopPropagation();
    /* a click chooses a row, and a click on a chosen row takes it back; Shift and click: from the last one to here; a drag: every row passed */
    if (e.shiftKey && anchor !== null) { for (const x of span(anchor, r)) picks.add(x); root.Grid.render(true); drawCols(); return; }
    adding = !picks.has(r); dragging = true;
    toggleRow(r);
  }
  function sheetMove(e) { if (!panelShown() || !dragging || anchor === null || !rowsPicked()) return; const r = rowAt(e); if (r === null || r === anchor) return; let ch = false; for (const x of span(anchor, r)) { if (adding && !picks.has(x)) { picks.add(x); ch = true; } else if (!adding && picks.has(x)) { picks.delete(x); ch = true; } } if (ch) { root.Grid.render(true); drawCols(); } }
  /* what the sheet shows of the question in hand (grid.js asks for these): the columns and rows pointed at, each
     with a mark that is not colour alone (a tick in a chosen title; a tick, a number, a flag or a cross beside the
     row number: rowTag) */
  function colMark(j) {
    if (!panelShown() || !own || !cq || cq.hidden) return '';
    const at = colState().at, t = root.TallyApp.table(), L = labelsOf(t), role = (L.cols[j] || {}).role;
    return (at === 'C1' && role === 'measure') || (at === 'C4' && role === 'id') || (at === 'C12' && role === 'holder' && L.cols[j].own) || (at === 'C26' && role === 'above' && L.cols[j].own) || (at === 'C2' && withRole(t, 'measure').includes(j)) ? 'rp-lit' : '';
  }
  function rowState(r) {
    if (!panelShown() || !own || !cq || cq.hidden) return null;
    const st = colState(), S = labelsOf(root.TallyApp.table()).sheet, at = st.at;
    if (rowsPicked() && picks.has(r)) return ['rp-cur', '✓'];
    if (['C12', 'C26'].includes(at) && part !== 'column') {
      const k = st.sets.findIndex(s => s.includes(r));
      if (k >= 0) {
        const s = st.sets[k], prev = s.includes(r - 1), next = s.includes(r + 1);
        const cls = `rp-set rp-set-${k % 6}${!prev ? ' rp-set-t' : ''}${!next ? ' rp-set-b' : ''}`;
        return [cls, k < 20 ? String.fromCharCode(0x2460 + k) : '(' + (k + 1) + ')'];
      }
    }
    if (['C14', 'C15', 'C17'].includes(at)) {
      if ((S.left || []).some(x => x.row === r && x.col === undefined)) return ['rp-out', '✕'];
      if ((S.flagged || []).some(x => x.row === r)) return ['rp-flag', '⚑'];
    }
    return null;
  }
  /* an empty cell the question is about: marked on the sheet ("?"), and ticked once chosen */
  /* while the card asks about cells (C13) or rows (C12, C15, C26 picking rows), the title rows' open-column box is not drawn: only what the
     question is about is marked on the sheet (round 3, 5 Dec 2026: Daniel, "it's not clear why the header row is highlighted, but you're
     talking about empty cells") */
  const cellFocus = () => !!(panelShown() && own && cq && !cq.hidden && (colState().at === 'C13' || rowsPicked()));
  const markFocus = () => { if (root.document) { root.document.body.classList.toggle('rp-cellfocus', cellFocus()); root.document.body.classList.toggle('rp-colask', !!colsAsked()); } };
  function cellMark(r, c) { return panelShown() && own && cq && !cq.hidden && colState().at === 'C13' && isOpenBlank(r, c) ? 'rp-blank' + (hlKey === r + ',' + c && pendOf.pid === own.pid ? ' rp-hl' : '') : ''; }
  const rowMark = r => (rowState(r) || [''])[0];
  const rowTag = r => (rowState(r) || ['', ''])[1];

  /* called by the app whenever the datasheet is shown or changes (app.js) */
  function refresh() {
    if (!doc || !mount()) return;
    if (doc.getElementById('data').hidden) return;
    if (root.Grid.fill) root.Grid.fill();
    const t = root.TallyApp ? root.TallyApp.table() : null, c = card(t);
    const key = JSON.stringify(c);
    if (key !== drawn) { drawn = key; const { el } = root.UI; intro.dataset.card = c.id; intro.replaceChildren(...c.lines.map(x => el('p', { text: x }))); }
    intro.hidden = c.id !== 'P0';
    if (sumEl && (c.id === 'P0' || c.id === 'P2')) sumEl.hidden = true;
    if (c.id === 'P0') { leave(); say(''); slot.hidden = true; cq.hidden = true; tipEl.hidden = true; markFocus(); return; }
    if (c.id === 'P2') { leave(); slot.hidden = true; tipEl.hidden = true; tick.hidden = true; cq.hidden = false; drawArrive(t, c); if (root.document) root.document.body.classList.remove('rp-cellfocus'); return; }   /* the columns card asks about columns: the column box shows again (review, 5 Dec 2026) */
    const has = take();
    if (has && TP().state().pack && !writing) { autoFill(); settle(); }
    if (has && TP().state().pack && colState().stage === 'pre' && !order().some(x => PRE.includes(x))) { if (firstEngine()) setCol({ stage: 'engine' }); else { pastEngine(true); } }   /* one column: nothing to point at first; nothing left to ask of the engine: its part is passed */
    const cols = has && !!TP().state().pack && colState().stage !== 'engine';
    slot.hidden = !has || cols; cq.hidden = !cols;
    markFocus();
    if (!cols) tipEl.hidden = true;
    if (!has) { if (sumEl) sumEl.hidden = true; return; }
    if (cols) { tick.hidden = true; if (!writing) { writeLabels(); drawCols(); } }
    else if (!writing) writeLabels();
    drawSum();
  }


  /* for checks and pictures, as qflow.js does for a question: Tally.html#sheet=new opens a new project on its
     datasheet; &name= names it; &paste= pastes that text as the clipboard would (through Grid.paste, with its limits
     and its escaping; at most 20,000 characters); &field= chooses the field pack, &run= gives answers (JSON by
     question id, at most 4,000 characters, read by the engine as a saved run is) and &ask= opens that question;
     &col= opens a question about the columns (JSON, at most 6,000 characters: { labels, at, ans, sets, part, picks,
     cells, reason }; &info= gives title row label answers (JSON by column number, at most 4,000 characters:
     { "0": { started, kept, by, ... } }); the labels are checked as saved labels are (sheet.js cleanLabels), the rest as the panel's own
     record is (mem), and what is picked against the sheet); &rail=off hides the left list and &width= sets the
     panel's width in rem, for this visit only */
  function linkCol(pid, o) {
    const t = root.TallyApp.table(); if (!t || !Object.prototype.hasOwnProperty.call(QS, o.at)) return;
    const L = X.cleanLabels(o.labels, t.cols.length); if (L) { X.ensure(t).labels = L; root.TallyApp.changed(); }
    keep(pid, { col: { stage: PRE.includes(o.at) ? 'pre' : 'post', eng: true, at: o.at, ans: o.ans, sets: o.sets } });
    const n = extent(t).rows, ints = v => (Array.isArray(v) ? v : []).slice(0, 5000);
    part = ['column', 'why', 'remove', 'fill'].includes(o.part) ? o.part : '';
    picks = new Set(ints(o.picks).filter(r => Number.isInteger(r) && r >= 0 && r < n));
    cells = new Set(ints(o.cells).filter(k => typeof k === 'string' && /^\d{1,7},\d{1,4}$/.test(k)));
    reason = typeof o.reason === 'string' ? o.reason.slice(0, 300) : '';
    refresh(); root.Grid.render(true);
  }
  function fromLink() {
    const q = new URLSearchParams(String(root.location.hash || '').replace(/^#/, ''));
    if (q.get('sheet') !== 'new' || !PR() || !root.TallyShell) return;
    const p = PR().addProject((q.get('name') || tr('New project')).slice(0, 80), null);
    if (q.get('field') && root.TRIAL_PACKS && Object.prototype.hasOwnProperty.call(root.TRIAL_PACKS, q.get('field'))) {
      let answers = {}; try { const a = JSON.parse((q.get('run') || '{}').slice(0, 4000)); if (a && typeof a === 'object' && !Array.isArray(a)) answers = a; } catch { answers = {}; }
      try { root.localStorage.setItem('tally.questions.v1.p.' + p.id, JSON.stringify({ visits: [], pack: q.get('field'), at: 1, answers })); } catch { /* no storage: the first question */ }
      if (SET.has(q.get('ask'))) keep(p.id, { at: q.get('ask') });
    }
    root.TallyShell.openProject(p.id, 'data');
    /* a link is for checks and pictures: its paste is confirmed as the detector suggests, unless &confirm=no shows the
       confirm step itself (panel.js drawArrive) */
    if (q.get('paste')) { root.Grid.paste(q.get('paste').slice(0, 20000)); const tb = root.TallyApp.table(); if (q.get('confirm') !== 'no' && tb && X.pending(tb)) { X.confirm(tb); if (root.TallyLabels && X.titled(tb)) root.TallyLabels.start(0); root.TallyApp.changed(); } }
    /* the title row's label answers, written as a typed answer is (sheet.js setLabel, with its limits) */
    if (q.get('info')) {
      let o = null; try { o = JSON.parse(q.get('info').slice(0, 4000)); } catch { o = null; }
      const t = root.TallyApp.table();
      if (t && o && typeof o === 'object' && !Array.isArray(o)) {
        for (const [c, rec] of Object.entries(o).slice(0, 60)) { const n = Number(c); if (!/^\d{1,3}$/.test(c) || n >= t.cols.length || !rec || typeof rec !== 'object') continue; for (const k of X.LKEYS) if (typeof rec[k] === 'string') X.setLabel(t, n, k, rec[k].slice(0, 300)); }
        root.TallyApp.changed();
      }
    }
    if (q.get('col')) { let o = null; try { o = JSON.parse(q.get('col').slice(0, 6000)); } catch { o = null; } if (o && typeof o === 'object' && !Array.isArray(o)) linkCol(p.id, o); }
    if (q.get('rail') === 'off') setRail(false, false);
    if (/^\d{1,2}(\.\d)?$/.test(q.get('width') || '')) setWidth(Number(q.get('width')), false);
  }
  if (doc) root.addEventListener('load', () => { if (Q()) Q().onShown(shown); fromLink(); });

  root.TallyPanel = { asksColumns: () => !!colsAsked(), pickTitle, keepWords, refresh, leave, extent, card, setMode, setWidth, setRail, setSide, panels: () => Object.assign({}, panels), WORDS, ASK, CQ, RQ, REPLACED,
    /* the column questions' logic, for tests without a page */
    columns: { titled, titleAnswers, ask, chooserFor, fieldWords, labelsOf, withRole, setRole, setDiffers, overTime, nodLines, addColumn, dropHolders, makeHolders, ownHolder, blankCells, setBlankWhy, whyOf, flag, unflag, findGiven, engineInto, readback, readbackLines, readbackText, steps, check, titleRow, known, peopleOf, peopleCols, setPeople, rowGroups, whoByGroup, compares, conductOf, makeRooms, dropRooms, ownRoom, roomsByGroup, allowCols, scoreWords, whysFor, sheetFill, togetherFrom, clearId, clearMeasures, clearHolder, DESIGN_FACTS }, AQ };
})(typeof globalThis !== 'undefined' ? globalThis : this);
