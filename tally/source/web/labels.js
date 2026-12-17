/* Tally label rows (Oscail Office), design key title-row-b (released 27 Nov 2026; picture
   docs/jobs/question-flow/title-row-window/TR-B.png; words docs/jobs/question-flow/FLOW.md "Version 6, final").
   After a paste the label rows open inside the datasheet, between the column titles and the data: one row per field,
   in the sheet's own columns. The left gutter holds "Copy" with a box for all, then one tick box and the field name
   per row. Only the open column has boxes to fill in; every other column shows its own answers in normal text and
   copied answers in grey. A click on a column title, or under it in its label cells, opens that column; Ctrl and
   click selects several. While the right panel asks the user to point at columns, a click in a closed column's
   label cells is the panel's answer instead, as a click on its title is.
   The bar above the sheet: Labels, the field, Copy to all, Copy to selected, Hide labels, Done. The field is a quiet
   button that opens the field of research window again ("Field: choose" when none is set; scope page Q143 b).
   The answers are kept with the column's details (sheet.js: labelFields, setLabel, copyLabels); the grid (grid.js)
   gives this file its place in the sheet and its undo. Every text from a sheet goes in as text, never as markup.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const U = root.UI, el = (...a) => U.el(...a), X = () => root.TallySheet;
  const tr = (x, v) => root.TALLY_T.tr(x, v);
  const GUTTER = 10.5, OPEN = 14.5;    /* rem: roomy open column so full choice names and examples never clip (Daniel, 13 Dec 2026) */
  const st = { active: false, open: 0, picked: new Set(), ticks: null, own: false, fold: false, kept: false, kb: false };
  let api = null, lab = null, bar = null, strip = null, foot = null;
  const help = new Set();   /* the fields whose "?" is open: a grey example in place */

  /* The Copy ticks: the design's (sheet.js FIELDS) until the user changes one; from then they are kept with the
     sheet's saved details (meta.ticks, read back through sheet.js cleanMeta: known fields only), so each project has
     its own and they are there again when the page is loaded anew. */
  const table = () => (api && api.table ? api.table() : null);
  function ticks() {
    if (st.ticks) return st.ticks;
    const t = table(), saved = (t && t.meta && t.meta.ticks) || {}, has = k => Object.prototype.hasOwnProperty.call(saved, k) && typeof saved[k] === 'boolean';
    return (st.ticks = Object.fromEntries(X().FIELDS.filter(f => f.k).map(f => [f.k, has(f.k) ? saved[f.k] : !!f.tick])));
  }
  /* a tick was changed: kept with the sheet (not a step for Undo: it changes no answer) */
  function keepTicks(quiet) { const t = table(); if (!t) return; X().ensure(t).ticks = Object.assign({}, ticks()); st.own = true; if (!quiet && api.changed) api.changed(false); }
  const living = () => !root.TallyField || root.TallyField.living();
  /* the rows under "More information" (species, strain, date started, where kept, measured by) are folded away until the user opens them, or
     until one of them holds an answer (Daniel, 8 Dec 2026: "never blank rows that go nowhere"); `more`: the user's own open or closed */
  const moreUsed = (t, rest) => rest.some(f => f.k && t.cols.some((_, j) => !!X().labelValue(t, j, f.k)));
  const moreOpen = (t, all) => { const at = all.findIndex(f => f.sec); return at < 0 ? true : typeof st.more === 'boolean' ? st.more : root.TALLY_LABELS_MORE === true || moreUsed(t, all.slice(at + 1)); };   /* TALLY_LABELS_MORE: the older page tests of these rows start with them open */
  const fields = t => { const all = X().labelFields(t, st.open, { living: living() }), at = all.findIndex(f => f.sec); return at < 0 || moreOpen(t, all) ? all : all.slice(0, at + 1); };
  const rowsOn = t => !!(st.active && t && X() && X().titled(t) && X().labelsShown());
  const barOn = t => !!(st.active && t && X() && X().titled(t));
  function clamp(t) { if (st.open >= t.cols.length) st.open = 0; for (const c of [...st.picked]) if (c >= t.cols.length || c === st.open) st.picked.delete(c); }

  /* the rows open on column c (after a paste: the first column pasted) */
  function start(c) { st.active = true; st.open = Math.max(0, c | 0); st.picked.clear(); st.fold = false; st.kept = false; X().showLabels(true); }
  function done() { help.clear(); closeMenu(); hideInfo(true); st.kb = false; st.active = false; st.picked.clear(); st.fold = false; st.kept = false; }
  function reset() { st.kb = false; st.active = false; st.open = 0; st.picked.clear(); st.ticks = null; st.own = false; st.fold = false; st.kept = false; }
  /* While the user works in the label rows, the right question panel folds to a thin strip, so the sheet has the
     width for its columns and copied answers are not cut (Daniel, 28 Nov 2026, Q140:
     docs/design/raw/2026-11-28-daniel-stop-tiny-pictures-get-this-done-move-on-...txt). It folds when the user first
     uses the rows (a box, a tick, a column, a Copy button); one click on the strip opens the panel again, and it then
     stays open; Hide labels and Done unfold it. */
  const folded = t => rowsOn(t) && st.fold;
  /* is the right panel, on view, asking the user to point at columns? (panel.js) */
  const asking = () => !!(!st.fold && root.TallyPanel && root.TallyPanel.asksColumns && root.TallyPanel.asksColumns());
  const closedCell = e => { const c = e && e.target && e.target.closest ? e.target.closest('.lc[data-c]') : null; return c && !c.classList.contains('open') ? c : null; };
  /* Tab from the sheet goes on to the right panel: the boxes of the label rows are Tab stops only after the user
     has opened them (Enter or Space on a title, or a click in them); Escape in a box closes them again (walk, 29 Nov 2026, problem 7). */
  function gate() { if (!root.document) return; const g = n => { if (n) n.tabIndex = st.kb ? 0 : -1; }; if (lab) lab.querySelectorAll('.lin, .lcal').forEach(g); g(document.getElementById('lb-all')); }
  function enter(c) { st.kb = true; pick(c, false); const h = document.querySelector(`.gh[data-c="${c}"]`); if (h) h.focus({ preventScroll: true }); }   /* Tab goes on into its boxes */
  function engage(e) { if (e && e.type === 'pointerdown' && !st.kb) { st.kb = true; gate(); } if (st.fold || st.kept || !st.active || !root.document) return; if (closedCell(e) && asking()) return;   /* that click answers the panel: it stays */
    st.fold = true; setTimeout(() => api.render(true), 0); }   /* after the click has landed in its box */
  function unfold() { st.fold = false; st.kept = true; api.render(true); const p = document.getElementById('rpanel'); if (p) { const f = p.querySelector('button, [tabindex="0"]'); if (f) f.focus(); } }

  /* a title was clicked: open that column, or with Ctrl (Cmd on a Mac) add it to the selected ones or take it out */
  /* (a click on a title does not fold the right panel: the panel's own questions ask for clicks on titles) */
  function pick(c, mod) {
    commit();
    if (mod) { if (c !== st.open) { if (st.picked.has(c)) st.picked.delete(c); else st.picked.add(c); } }
    else { st.open = c; st.picked.clear(); }
    api.render(true);
  }
  /* what is typed in a box is kept when the box is left; this keeps it before anything else is drawn */
  function commit() { const a = root.document ? document.activeElement : null; if (a && lab && lab.contains(a) && a.dataset.k && typeof a.blur === 'function') a.blur(); }
  function write(k, v) {
    const t = api.table(); if (X().labelValue(t, st.open, k) === String(v).replace(/\s+/g, ' ').trim()) return;
    api.record('Label');
    let renamed = X().setLabel(t, st.open, k, v);
    /* Select several columns, type once, all get it (Daniel, 4 Dec 2026: "spreadsheet-style Copy"): the answer goes to the
       selected columns too, in grey, in the same step for Undo. Copy to all and Copy to selected stay beside the ticks. */
    if (st.picked.size && k !== 'many') { const r = X().copyLabels(t, st.open, k === 'one' ? ['one'] : [k], [...st.picked], true); renamed = renamed || r.renamed; }
    setTimeout(() => api.changed(renamed), 0);   /* after the focus has moved to the next box, which the redraw keeps */
  }
  function copy(to, over) {
    commit(); engage();
    const t = api.table(), keys = fields(t).filter(f => f.k && ticks()[f.k]).map(f => f.k);
    api.record('Copy labels');
    const r = X().copyLabels(t, st.open, keys, to, over);
    api.changed(r.renamed);
  }
  const copyAll = () => { const t = api.table(); copy(X().usedCols(t).filter(c => c !== st.open), false); };
  const copySelected = () => copy([...st.picked], true);

  /* Rich, structured hover-over (i) help cards with nested examples for every column field (no "Such as" filler) */
  const INFO = {
    holds: {
      title: 'What this column holds',
      lead: 'Tells Tally what role this column plays in figures, results, and test selection.',
      items: [
        ['An ID or a name', 'Unique code for each row (M01, Fly_12, Plot A).'],
        ['A group', 'Treatment, diet, or condition to compare (Control / Treated, High / Low sugar).'],
        ['Sex', 'Biological sex (Female / Male, M / F). Tally automatically annotates and splits groups by sex.'],
        ['A measurement', 'The outcome numbers you measured or counted (body weight, lifespan, concentration).'],
        ['A date or a time', 'When each reading was taken (28 Oct 2026, Day 7, 14:30).'],
        ['Something else', 'Extra context such as batch, cage, block, or notes. Kept safely and available as a blocking or grouping factor.'],
      ],
    },
    one: {
      title: 'Each row is one',
      lead: 'What a single row in this table represents (singular and plural). Used to write clear figure captions and report text.',
      items: [
        ['Animals / organisms', 'mouse (mice), fly (flies), larva (larvae), plant (plants)'],
        ['Clinical / human', 'participant (participants), patient (patients), student (students)'],
        ['Lab / physical', 'sample (samples), well (wells), plot (plots), replicate (replicates)'],
      ],
    },
    unit: {
      title: 'Measurement unit',
      lead: 'Shown on figure axes, summary tables, and reports. Picking a physical unit automatically fills in Type of number.',
      items: [
        ['Mass', 'pg, ng, \u00b5g, mg, g, kg'],
        ['Length / volume', '\u00b5m, mm, cm, m, \u00b5L, mL, L'],
        ['Time / other', 's, min, h, d, %, \u00b0C, mM, \u00b5M, cells/mL, CFU/mL'],
      ],
    },
    sort: {
      title: 'Type of number',
      lead: 'Helps Tally choose tests that match how these numbers behave.',
      items: [
        ['Measured amount', 'Continuous scale values (21.4 mg, 3.8 cm, 37.2 \u00b0C). Auto-filled when a physical unit is entered.'],
        ['Ratio or percentage', 'Proportions, rates, or percentages derived from two quantities (15.2%, 0.42, shell ratio, survival rate). Auto-filled when a title includes ratio or %.'],
        ['Count', 'Whole-number counts of items or events (0, 5, 12 colonies; cells/mL).'],
        ['Score or rating', 'Ordered scale or rubric scores (1 to 5 pain score, 0 to 10 severity).'],
        ['Yes or no (1 or 0)', 'Binary outcomes coded as 1 or 0 (survived = 1, died = 0).'],
        ['Category code', 'Numbers standing for named categories (1 = control, 2 = low, 3 = high).'],
        ['Time to event', 'Duration until an event happens (days until death or germination).'],
      ],
    },
    dmeasured: { title: 'Date measured', lead: 'When these readings were taken (e.g. 28 Oct 2026 or 14:30). Used for longitudinal checks and Methods wording.' },
    species: { title: 'Species', lead: 'Organism studied (e.g. Mus musculus, Drosophila melanogaster, Arabidopsis thaliana). Included in Methods text.' },
    strain: { title: 'Strain or line', lead: 'Genetic background, cultivar, or cell line (e.g. C57BL/6J, Oregon-R, HeLa).' },
    started: { title: 'Date started', lead: 'Start date of the experiment or cohort (e.g. 28 Oct 2026).' },
    kept: { title: 'Where kept', lead: 'Housing, room, greenhouse, or incubator location (e.g. room 3, rack B).' },
    by: { title: 'Measured by', lead: 'Person who recorded this column (initials or name, e.g. DB).' },
  };
  const EX = { holds: 'an ID, a group, a measurement, a date or something else', one: 'mouse (mice)', measured: 'body weight', unit: 'mg, \u00b5g, pg, g, mm, mL, \u00b0C', sort: 'measured amount, count, score, yes/no, category, time to event', dmeasured: '28 Oct 2026, 14:30', species: 'Mus musculus', strain: 'C57BL/6J', started: '28 Oct 2026', kept: 'room 3, rack B', by: 'initials, AB', notes: 'fed at 9' };
  let popEl = null, popTimer = 0;
  function hideInfo(immediate) {
    clearTimeout(popTimer);
    if (!popEl) return;
    const drop = () => { if (popEl) { popEl.remove(); popEl = null; } };
    if (immediate) drop();
    else popTimer = setTimeout(drop, 140);
  }
  /* Per-choice (i) help cards: hovering (i) on an individual option explains ONLY that single topic, never unrelated choices */
  const CHOICE_INFO = {
    'holds:id': {
      title: 'An ID or a name',
      lead: 'A unique identifier for each row or subject (e.g. F01, M12, Plot_A, Patient_4).',
      items: [['How Tally uses it', 'Matches repeated measurements of the same individual across rows or timepoints, and labels individual points on figures.']],
    },
    'holds:group': {
      title: 'A group or treatment',
      lead: 'The condition, treatment, diet, or category you want to compare (e.g. Control / Treated, High / Low sugar, Site A / B / C).',
      items: [['How Tally uses it', 'Splits your measurements into groups for figures, summary tables, and statistical comparisons.']],
    },
    'holds:sex': {
      title: 'Biological sex',
      lead: 'Records biological sex for each individual (e.g. Female / Male, F / M).',
      items: [['How Tally uses it', 'Automatically annotates and splits groups and growth curves by sex (Female vs Male) without needing extra setup.']],
    },
    'holds:measure': {
      title: 'A measurement',
      lead: 'The numeric outcome you measured, counted, or scored (e.g. body mass in g, lifespan in days, length in mm, cell count).',
      items: [['How Tally uses it', 'Plotted on the y-axis and analysed across groups or timepoints.']],
    },
    'holds:date': {
      title: 'A date or a time',
      lead: 'When each observation or reading was recorded (e.g. Day 1, 28 Oct 2026, Week 4, 14:30).',
      items: [['How Tally uses it', 'Orders longitudinal or repeated-measures data cleanly along the time axis.']],
    },
    'holds:other': {
      title: 'Something else (context / notes)',
      lead: 'Extra study context such as cage, batch, room, block, or end-of-trial status (e.g. Completed, Spinning on day 8).',
      items: [['How Tally uses it', 'Kept safely with your table and available as a cluster, block, or note without getting mixed into measurements.']],
    },
    'sort:number': {
      title: 'Measured amount',
      lead: 'Continuous numbers on a measurement scale (e.g. 1.42 g, 21.4 mg, 3.8 cm, 37.2 \u00b0C).',
      items: [['How Tally uses it', 'Routes to continuous tests (Welch t-test, ANOVA, regression, mixed models) and mean/CI plots.']],
    },
    'sort:ratio': {
      title: 'Ratio or percentage',
      lead: 'Proportions, rates, or percentages derived from two quantities (e.g. 18.4%, 0.42, cocoon shell ratio).',
      items: [['How Tally uses it', 'Keeps percentage/ratio formatting on axes and flags bounded-scale checks cleanly.']],
    },
    'sort:count': {
      title: 'Count',
      lead: 'Whole-number counts of items, organisms, or events (e.g. 0, 5, 12 colonies, 42 eggs).',
      items: [['How Tally uses it', 'Routes to count-appropriate checks and tests (e.g. Poisson / negative binomial or rank tests when skewed).']],
    },
    'sort:score': {
      title: 'Score or rating',
      lead: 'Ordered rubric or scale scores where steps are ordered but not strictly equal (e.g. 1 to 5 pain or condition score).',
      items: [['How Tally uses it', 'Prefers rank/ordinal summaries (median and IQR) and rank-based tests.']],
    },
    'sort:yesno': {
      title: 'Yes or no (1 or 0)',
      lead: 'Binary outcomes with two states (e.g. survived / died, pass / fail, 1 / 0).',
      items: [['How Tally uses it', 'Routes to proportions, Fisher/chi-squared, or logistic models.']],
    },
    'sort:category': {
      title: 'Category code',
      lead: 'Numbers used merely as labels for named groups (e.g. 1 = Control, 2 = Low, 3 = High).',
      items: [['How Tally uses it', 'Prevents Tally from mistakenly averaging category codes as if they were measurements.']],
    },
    'sort:time': {
      title: 'Time to event',
      lead: 'Duration until an event happens, possibly with censored subjects who did not yet experience the event (e.g. days until death or pupation).',
      items: [['How Tally uses it', 'Routes to survival curves (Kaplan-Meier) and log-rank comparisons.']],
    },
  };
  function showInfo(k, anchor) {
    const data = CHOICE_INFO[k] || INFO[k];
    if (!data || !root.document || !document.body) return;
    clearTimeout(popTimer);
    if (popEl) popEl.remove();
    const list = Array.isArray(data.items) && data.items.length
      ? el('dl', { class: 'lpop-dl' }, ...data.items.flatMap(([term, desc]) => [el('dt', { text: tr(term) }), el('dd', { text: tr(desc) })]))
      : null;
    popEl = el('div', { class: 'lpop', role: 'tooltip', onmouseenter: () => clearTimeout(popTimer), onmouseleave: () => hideInfo(false) },
      el('div', { class: 'lpop-h', text: tr(data.title) }),
      el('p', { class: 'lpop-p', text: tr(data.lead) }),
      list);
    document.body.append(popEl);
    if (anchor && anchor.getBoundingClientRect) {
      const b = anchor.getBoundingClientRect(), pw = popEl.offsetWidth || 340, ph = popEl.offsetHeight || 160;
      const left = Math.min(Math.max(12, b.right + 8), Math.max(12, root.innerWidth - pw - 12));
      const top = Math.min(Math.max(12, b.top - 10), Math.max(12, root.innerHeight - ph - 12));
      popEl.style.left = left + 'px';
      popEl.style.top = top + 'px';
    }
  }
  /* the Unit box: shows common units on focus/click (mg, µg, pg, g, mm, mL, °C...) and filters as the user types */
  function unitBox(box) {
    const input = box, list = el('ul', { class: 'lsug', role: 'listbox', hidden: true, 'aria-label': tr('Suggested units') });
    let at = -1;
    const items = () => [...list.querySelectorAll('li')];
    const mark = () => items().forEach((n, i) => { n.classList.toggle('on', i === at); n.setAttribute('aria-selected', String(i === at)); });
    const close = () => { list.hidden = true; at = -1; };
    const pickIt = u => { input.value = u; close(); write('unit', u); };
    const fill = () => {
      const sug = X().unitSuggest(input.value, 14); at = -1;
      list.replaceChildren(...sug.map(u => el('li', { role: 'option', 'data-u': u, text: u, onpointerdown: e => { e.preventDefault(); pickIt(u); } })));
      list.hidden = !sug.length;
    };
    input.addEventListener('focus', fill);
    input.addEventListener('pointerdown', fill);
    input.addEventListener('input', fill);
    input.addEventListener('blur', () => setTimeout(close, 120));
    input.addEventListener('keydown', e => {
      if (list.hidden) return;
      const n = items().length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at += e.key === 'ArrowDown' ? 1 : -1; if (at >= n) at = -1; if (at < -1) at = n - 1; mark(); }
      else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); e.stopPropagation(); pickIt(items()[at].dataset.u); }
      else if (e.key === 'Escape') { e.stopPropagation(); close(); }
    }, true);
    return el('span', { class: 'lunit' }, input, list);
  }
  const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const CHOICE_EX = {
    holds: {
      id: one => one ? `Unique label per ${one} (e.g. A01, S12, Row_1)` : 'Unique label per row (e.g. M01, S12, Plot A)',
      group: one => one ? `Condition or treatment for each ${one} (e.g. Control / Treated, High / Low)` : 'Treatment, diet, or condition (e.g. Control / Treated, High / Low)',
      sex: one => one ? `Biological sex of each ${one} (Female / Male): splits groups automatically` : 'Biological sex (Female / Male, M / F): splits groups automatically',
      measure: one => one ? `Measured number for each ${one} (e.g. mass, length, lifespan, score)` : 'Outcome number you measured or counted (e.g. mass, length, concentration)',
      date: () => 'When a reading was taken (e.g. Day 1, 28 Oct 2026, 14:30)',
      other: () => 'Extra factor or context (e.g. cage, batch, block, room, notes)',
    },
    sort: {
      number: () => 'Continuous measured amount (e.g. 21.4 mg, 3.8 cm, 37.2 \u00b0C)',
      ratio: () => 'Proportion, rate, or percentage (e.g. 15.2%, 0.42, shell ratio)',
      count: () => 'Whole-number count of items or events (e.g. 0, 5, 12 colonies)',
      score: () => 'Ordered rubric or rating scale (e.g. 1 to 5 pain score, 0 to 10)',
      yesno: () => 'Binary outcome coded as 1 or 0 (e.g. survived = 1, died = 0)',
      category: () => 'Numeric code standing for named groups (e.g. 1 = low, 2 = high)',
      time: () => 'Duration until an event occurred (e.g. days until germination or death)',
    },
  };
  let menuEl = null;
  function closeMenu() {
    hideInfo(true);
    if (menuEl) { menuEl.remove(); menuEl = null; }
  }
  function openChoiceMenu(t, c, f, anchor, curVal, onPick) {
    if (!root.document || !document.body) return;
    closeMenu();
    hideInfo(true);
    const one = X().labelValue(t, c, 'one') || '';
    const choices = X().labelChoices(t, c, f.k);
    const exMap = CHOICE_EX[f.k] || {};
    const rows = choices.map(([val, text]) => {
      const exFn = exMap[val];
      const exTxt = typeof exFn === 'function' ? exFn(one) : '';
      const infoKey = CHOICE_INFO[f.k + ':' + val] ? (f.k + ':' + val) : f.k;
      const colVals = t && t.cols && t.cols[c] ? t.cols[c].cells.slice(0, t.rows).map(x => String(x || '').trim()).filter(Boolean) : [];
      const fCount = val === 'sex' ? colVals.filter(x => /^(f|female|females|♀)$/i.test(x)).length : 0;
      const mCount = val === 'sex' ? colVals.filter(x => /^(m|male|males|♂)$/i.test(x)).length : 0;
      const sexSub = f.k === 'holds' && val === 'sex'
        ? el('div', { class: 'lm-sexbar', role: 'group', 'aria-label': tr('Sex groups') },
            el('button', {
              type: 'button', class: 'lm-sexbtn' + (fCount ? ' has' : ''),
              title: tr('Set this column as Sex (Female / Male)'),
              onclick: ev => { ev.stopPropagation(); closeMenu(); onPick('sex'); },
              text: fCount ? tr('Female ({n})', { n: fCount }) : tr('Female'),
            }),
            el('button', {
              type: 'button', class: 'lm-sexbtn' + (mCount ? ' has' : ''),
              title: tr('Set this column as Sex (Female / Male)'),
              onclick: ev => { ev.stopPropagation(); closeMenu(); onPick('sex'); },
              text: mCount ? tr('Male ({n})', { n: mCount }) : tr('Male'),
            }))
        : null;
      return el('div', {
        class: 'lm-row' + (val === curVal ? ' on' : '') + (sexSub ? ' has-sub' : ''),
        role: 'option',
        'aria-selected': String(val === curVal),
        tabindex: '0',
        onclick: () => { closeMenu(); onPick(val); },
        onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); closeMenu(); onPick(val); } else if (e.key === 'Escape') { e.preventDefault(); closeMenu(); anchor.focus(); } },
      },
      el('div', { class: 'lm-lcol' }, el('span', { class: 'lm-lbl', text }), sexSub),
      el('span', { class: 'lm-ex', text: tr(exTxt) }),
      (CHOICE_INFO[infoKey] || INFO[f.k]) ? el('button', {
        type: 'button',
        class: 'lm-info',
        tabindex: '-1',
        'aria-label': tr('More information about {item}', { item: text }),
        svg: root.TallyIcons ? root.TallyIcons.svg('info') : '',
        onmouseenter: ev => showInfo(infoKey, ev.currentTarget),
        onmouseleave: () => hideInfo(false),
        onclick: ev => { ev.stopPropagation(); showInfo(infoKey, ev.currentTarget); },
      }) : null);
    });
    const head = el('div', { class: 'lm-head' },
      el('span', { text: tr(f.name) }),
      el('span', { text: tr('Examples') }),
      el('span', { text: '' }));
    menuEl = el('div', { class: 'lmenu', role: 'listbox', 'aria-label': tr(f.name) }, head, ...rows);
    document.body.append(menuEl);
    if (anchor && anchor.getBoundingClientRect) {
      const b = anchor.getBoundingClientRect();
      const mw = menuEl.offsetWidth || 460, mh = menuEl.offsetHeight || 240;
      const left = Math.max(10, Math.min(b.left, (root.innerWidth || 1280) - mw - 12));
      const top = (b.bottom + 4 + mh <= (root.innerHeight || 768) - 8) ? b.bottom + 4 : Math.max(10, b.top - mh - 4);
      menuEl.style.left = left + 'px';
      menuEl.style.top = top + 'px';
    }
    const first = menuEl.querySelector('.lm-row.on, .lm-row');
    if (first) first.focus({ preventScroll: true });
  }
  /* the box of a field in the open column */
  function control(t, f, name) {
    const c = st.open, v = X().labelValue(t, c, f.k), label = tr('{field} of {column}', { field: tr(f.name), column: name });
    const keys = e => {
      e.stopPropagation();
      if (e.key === 'F1') { e.preventDefault(); const k = e.target.dataset.k === 'many' ? 'one' : e.target.dataset.k; if (EX[k]) { if (help.has(k)) help.delete(k); else help.add(k); api.render(true); } }   /* the keyboard's way to the "?" (a Tab stop of its own would break the tab order of the boxes) */
      if (e.key === 'Escape') { closeMenu(); e.target.value = e.target.dataset.was || ''; st.kb = false; gate(); e.target.blur(); api.focus(); }
      if (e.key === 'Enter' && e.target.tagName !== 'SELECT') { e.preventDefault(); const all = [...lab.querySelectorAll('.lc.open [data-k]')], i = all.indexOf(e.target); (all[i + 1] || e.target).focus(); if (!all[i + 1]) e.target.blur(); }
    };
    const box = (k, value, extra) => el('input', Object.assign({ type: 'text', class: 'lin', 'data-k': k, 'data-was': value, value, 'aria-label': label, autocomplete: 'off', spellcheck: 'false', onkeydown: keys, onchange: e => write(k, e.target.value) }, extra || {}));
    /* the format bar over a selection (Part B: one bar everywhere): real super and subscript characters, Greek and symbols */
    const boxBar = (k, value, extra) => { const i = box(k, value, extra); if (root.TallyFormatBar) root.TallyFormatBar.input(i); return i; };
    if (f.kind === 'select') {
      const choices = X().labelChoices(t, c, f.k);
      const sel = el('select', { class: 'lin lsel-sr', 'data-k': f.k, 'aria-label': label, tabindex: '-1', onkeydown: keys, onchange: e => write(f.k, e.target.value) },
        el('option', { value: '', text: tr('Choose') }), ...choices.map(([val, text]) => el('option', { value: val, text })));
      sel.value = v;
      const curText = (choices.find(x => x[0] === v) || ['', ''])[1];
      const pickBtn = el('button', {
        type: 'button',
        class: 'lin lpick' + (!curText ? ' empty' : ''),
        'aria-haspopup': 'listbox',
        'aria-label': label,
        title: curText || tr('Choose'),
        onclick: e => {
          e.stopPropagation();
          if (menuEl) { closeMenu(); return; }
          openChoiceMenu(t, c, f, e.currentTarget, v, val => { sel.value = val; write(f.k, val); });
        },
        onkeydown: e => {
          e.stopPropagation();
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openChoiceMenu(t, c, f, e.currentTarget, v, val => { sel.value = val; write(f.k, val); });
          } else if (e.key === 'Escape') { closeMenu(); st.kb = false; gate(); e.target.blur(); api.focus(); }
        },
      }, el('span', { class: 'lpick-t', text: curText || tr('Choose') }), el('span', { class: 'lpick-ch', 'aria-hidden': 'true', text: '\u25be' }));
      const sexQuick = f.k === 'holds' && v === 'sex' ? (() => {
        const vals = t && t.cols && t.cols[c] ? t.cols[c].cells.slice(0, t.rows).map(x => String(x || '').trim()).filter(Boolean) : [];
        const fc = vals.filter(x => /^(f|female|females|♀)$/i.test(x)).length;
        const mc = vals.filter(x => /^(m|male|males|♂)$/i.test(x)).length;
        return el('div', { class: 'lsex-quick', 'aria-label': tr('Detected sex groups') },
          el('span', { class: 'lsex-pill' + (fc ? ' on' : ''), text: fc ? tr('Female ({n})', { n: fc }) : tr('Female') }),
          el('span', { class: 'lsex-pill' + (mc ? ' on' : ''), text: mc ? tr('Male ({n})', { n: mc }) : tr('Male') }));
      })() : null;
      return el('span', { class: 'lpickw' + (sexQuick ? ' with-sex' : '') }, el('span', { class: 'lpick-top' }, pickBtn, sel), sexQuick);
    }
    if (f.k === 'one') {
      const many = X().labelValue(t, c, 'many');
      return el('span', { class: 'lone' }, box('one', v, { placeholder: help.has('one') ? null : tr(oneExample()), maxlength: '60' }),
        el('span', { class: 'lmany' }, box('many', many, { 'aria-label': tr('More than one of {column} are called', { column: name }), placeholder: tr('plural'), maxlength: '60', size: String(Math.max(6, Math.min(9, many.length || 6))) })));
    }
    if (f.date) {
      const date = el('input', { type: 'date', class: 'ldate', tabindex: '-1', 'aria-hidden': 'true', onkeydown: keys,
        onchange: e => { const d = e.target.valueAsDate; if (!d) return; const b = e.target.parentNode.querySelector('.lin'); b.value = DATE.format(d); write(f.k, b.value); } });
      return el('span', { class: 'lwhen' }, box(f.k, v, { maxlength: '40' }),   /* no example: "for date example in the header row, leave it blank, people know what a date is" (Daniel, 5 Dec 2026, design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-...); a date is kept as typed, in any form */
        el('button', { type: 'button', class: 'lcal', 'aria-label': tr('Pick {field} from a calendar', { field: tr(f.name) }), svg: root.TallyIcons ? root.TallyIcons.svg('cal') : '', onkeydown: e => e.stopPropagation(), onclick: () => { try { date.showPicker(); } catch { date.focus(); } } }), date);
    }
    const plain = boxBar(f.k, v, { placeholder: f.ph && !help.has(f.k) ? tr(f.ph) : null,   /* the example once: the "?" bubble, or the box's own words */ maxlength: String(f.k === 'notes' ? 300 : f.k === 'unit' ? 60 : 120) });
    /* the Species box: italic while it is not being typed in, when it holds a Latin name (worked out when drawn, never stored; polish, 5 Dec 2026) */
    if (f.k === 'species') { const lat = () => plain.classList.toggle('lat', latin(plain.value)); lat(); plain.addEventListener('input', lat); }
    return f.k === 'unit' ? unitBox(plain) : plain;
  }

  /* clean examples for "Each row is one" without "Such as" filler */
  const ONE_EG = { mice: 'mouse', flies: 'fly', silkworms: 'larva', plants: 'plant', cells: 'sample', chemistry: 'sample', physics: 'sample', 'silk-materials': 'sample', medicine: 'participant', psychology: 'participant', education: 'participant', sports: 'participant' };
  const oneExample = () => { const F = root.TallyField, p = F && F.sheetPack ? F.sheetPack() : null; return (p && ONE_EG[p]) || 'mouse'; };
  /* a species typed as a Latin name (species.js): shown italic, its Latin parts only where the words are drawn as text */
  const latin = v => !!(root.TallySpecies && v && root.TallySpecies.isLatin(v));
  /* the rows, drawn again whenever the sheet is; the box in use keeps the focus and what is being typed in it */
  function draw(t, gcols) {
    if (!lab) return 0;
    const on = rowsOn(t);
    lab.hidden = !on;
    if (!on) { lab.replaceChildren(); return 0; }
    clamp(t);
    if (st.own && st.ticks && JSON.stringify((t.meta && t.meta.ticks) || null) !== JSON.stringify(st.ticks)) X().ensure(t).ticks = Object.assign({}, st.ticks);   /* Undo put older details back: the ticks on screen stay the sheet's */
    const act = document.activeElement, keep = act && lab.contains(act) && act.dataset.k ? { k: act.dataset.k, v: act.value, a: act.selectionStart, b: act.selectionEnd } : null;
    const tick = act && lab.contains(act) && act.dataset.tick ? act.dataset.tick : null;
    const fs = fields(t), tk = ticks(), S = X(), name = S.title(t, st.open)[0] || tr('column {letter}', { letter: S.letter(st.open) });
    const rows = fs.map((f, i) => {
      if (f.sec) { const open = moreOpen(t, X().labelFields(t, st.open, { living: living() }));
        return el('div', { class: 'lrow lsec' + (i === fs.length - 1 ? ' last' : ''), role: 'row', 'data-k': 'more', style: { gridTemplateColumns: gcols } }, el('div', { class: 'lg', role: 'rowheader' },
          el('button', { type: 'button', class: 'lmore', 'aria-expanded': String(open), tabindex: st.kb ? '0' : '-1',   /* a Tab stop in the keyboard's own way through the boxes (Enter on a title), open or folded, as the boxes are */ onclick: () => { st.more = !open; api.render(true); }, onkeydown: e => e.stopPropagation() }, el('span', { text: tr(f.sec) }))), ...t.cols.map((_, j) => el('div', { class: 'lc' + (j === st.open ? ' open' : '') + (st.picked.has(j) ? ' sel' : ''), role: 'gridcell', 'data-c': j }))); }
      const id = 'lb-f-' + f.k;
      return el('div', { class: 'lrow' + (i === fs.length - 1 ? ' last' : ''), role: 'row', 'data-k': f.k, style: { gridTemplateColumns: gcols } },
        el('div', { class: 'lg', role: 'rowheader' },
          el('input', { type: 'checkbox', class: 'lcb', 'data-tick': f.k, tabindex: '-1', checked: tk[f.k], 'aria-label': tr('Copy {field}', { field: tr(f.name) }), onkeydown: tickKeys, onchange: e => { tk[f.k] = e.target.checked; keepTicks(); api.render(true); } }),
          el('span', { class: 'lf', id }, el('span', { text: tr(f.name) }), f.rec ? el('small', { class: 'lrec', text: tr('Recommended') }) : null),
          INFO[f.k] ? el('button', { type: 'button', class: 'lq', 'data-help': f.k, tabindex: '-1', 'aria-label': tr('Information about {field}', { field: tr(f.name) }),
            svg: root.TallyIcons ? root.TallyIcons.svg('info') : '',
            onmouseenter: e => showInfo(f.k, e.currentTarget),
            onmouseleave: () => hideInfo(false),
            onfocus: e => showInfo(f.k, e.currentTarget),
            onblur: () => hideInfo(false),
            onclick: e => { e.stopPropagation(); showInfo(f.k, e.currentTarget); }, onkeydown: e => e.stopPropagation() }) : null),
        ...t.cols.map((_, j) => {
          if (j === st.open) return el('div', { class: 'lc open', role: 'gridcell', 'data-c': j }, control(t, f, name));
          const a = S.label(t, j, f.k);
          const al = t.meta && t.meta.cols[j] && t.meta.cols[j].align;
          return el('div', { class: 'lc' + (st.picked.has(j) ? ' sel' : '') + (al ? ' al-' + al.h : ''), role: 'gridcell', 'data-c': j, title: a.text || null }, a.text ? (f.k === 'species' && latin(a.text) ? el('span', { class: a.copied ? 'lv cp' : 'lv' }, ...root.TallySpecies.runs(a.text).map(r => (r.italic ? el('i', { text: r.text }) : r.text))) : el('span', { class: a.copied ? 'lv cp' : 'lv', text: a.text })) : null);
        }));
    });
    lab.replaceChildren(...rows);
    if (tick) { const n = lab.querySelector(`[data-tick="${tick}"]`); if (n) n.focus({ preventScroll: true }); }
    if (keep) { const n = lab.querySelector(`.lc.open [data-k="${keep.k}"]`); if (n) { if (n.tagName !== 'SELECT' && n.value !== keep.v) n.value = keep.v; n.focus({ preventScroll: true }); try { n.setSelectionRange(keep.a, keep.b); } catch { /* a list has no caret */ } if (keep.k === 'unit') n.dispatchEvent(new Event('input')); } }   /* the panel folding redraws the rows: the Unit list is offered again */
    gate();
    return lab.offsetHeight;
  }
  /* The tick boxes are one stop for the Tab key (the "Copy" box above them); the arrow keys go up and down the boxes,
     Space ticks. So Tab goes from box to box of the open column without a tick box in between. */
  function tickKeys(e) {
    e.stopPropagation();
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [document.getElementById('lb-all'), ...lab.querySelectorAll('[data-tick]')].filter(Boolean), i = all.indexOf(e.target), n = all[i + (e.key === 'ArrowDown' ? 1 : -1)];
    if (n) n.focus();
  }
  /* the corner above the gutter: "Copy" with the box for all (a dash when only some are ticked) */
  function corner(t) {
    const tk = ticks(), ks = fields(t).filter(f => f.k && f.k !== 'holds').map(f => f.k), n = ks.filter(k => tk[k]).length;
    const cb = el('input', { type: 'checkbox', class: 'lcb', id: 'lb-all', 'aria-label': tr('Tick every row for copying'), onkeydown: tickKeys, onchange: () => { const all = n < ks.length; for (const k of ks) tk[k] = all; tk.holds = false; keepTicks(); engage(); api.render(true); } });
    if (root.document && !st.kb) cb.tabIndex = -1;
    cb.checked = n === ks.length && n > 0; cb.indeterminate = n > 0 && n < ks.length;
    /* Copy to all and Copy to selected sit right beside the ticks that choose what is copied (polish, 5 Dec 2026: Daniel, "move the
       Copy / Copy selected buttons right beside the toggle ticks that choose what is copied (they are still far apart)") */
    const Ctrl = /Mac|iPhone|iPad/.test((root.navigator && root.navigator.platform) || '') ? 'Cmd' : 'Ctrl';
    const btn = (text, fn, attrs) => el('button', Object.assign({ type: 'button', class: 'lb', text, onclick: fn, onkeydown: e => e.stopPropagation() }, attrs));
    return el('div', { class: 'lall' }, cb,
      btn(tr('Copy to all'), copyAll, { 'data-act': 'all', title: tr('Copies to all column headers') }),
      btn(tr('Copy to selected'), copySelected, { 'data-act': 'selected', disabled: st.picked.size === 0, title: tr('Copies to all highlighted column headers. Select several with {Ctrl} and click', { Ctrl }) }));
  }
  /* the bar above the sheet */
  function drawBar(t) {
    if (!bar) return;
    const on = barOn(t);
    bar.hidden = !on; document.body.classList.toggle('lbbar', on);
    /* the fold of the right panel, and its strip */
    const f = folded(t), was = document.body.classList.contains('lbfold');
    document.body.classList.toggle('lbfold', f);
    if (strip) { strip.hidden = !f; if (f && !strip.firstChild) strip.append(el('span', { class: 'i', svg: root.TallyIcons ? root.TallyIcons.svg('chevl') : '' }), el('span', { class: 'lw', text: tr('Questions') })); }
    if (f !== was && root.Grid && root.Grid.fill) setTimeout(() => { root.Grid.fill(); api.render(true); }, 0);   /* the sheet fills the width it now has */
    if (!on) { bar.replaceChildren(); if (foot) { foot.replaceChildren(); foot.hidden = true; } return; }
    const btn = (text, fn, attrs) => el('button', Object.assign({ type: 'button', class: 'lb', text, onclick: fn }, attrs || {}));
    /* Study-level quick inputs right on the Labels bar (Daniel, 13 Dec 2026): entering what each row is (and optional species/type) immediately informs all column dropdowns and guided sentences */
    const curOne = (() => { for (let j = 0; j < t.cols.length; j++) { const v = X().labelValue(t, j, 'one'); if (v) return v; } return ''; })();
    const curSp = (() => { for (let j = 0; j < t.cols.length; j++) { const v = X().labelValue(t, j, 'species'); if (v) return v; } return ''; })();
    const setStudyField = (k, val) => {
      const clean = String(val || '').replace(/\s+/g, ' ').trim();
      const used = X().usedCols(t);
      if (!used.length) return;
      api.record('Label');
      X().setLabel(t, st.open, k, clean);
      if (clean) X().copyLabels(t, st.open, [k], used.filter(j => j !== st.open), true);
      api.changed(false);
      api.render(true);
    };
    const subjIn = el('input', {
      type: 'text', class: 'glbar-in', value: curOne, maxlength: '60',
      placeholder: tr('e.g. sample, larva, patient'),
      'aria-label': tr('Each row is one'),
      onkeydown: e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); setStudyField('one', e.target.value); e.target.blur(); } },
      onchange: e => setStudyField('one', e.target.value),
    });
    const spIn = el('input', {
      type: 'text', class: 'glbar-in', value: curSp, maxlength: '120',
      placeholder: tr('Optional (e.g. Mus musculus)'),
      'aria-label': tr('Species or type (optional)'),
      onkeydown: e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); setStudyField('species', e.target.value); e.target.blur(); } },
      onchange: e => setStudyField('species', e.target.value),
    });
    bar.replaceChildren(
      el('h2', { text: tr('Labels') }),
      el('label', { class: 'glbar-f' }, el('span', { text: tr('Each row is one:') }), subjIn),
      el('label', { class: 'glbar-f' }, el('span', { text: tr('Species / type:') }), spIn));
    /* the one Done, in a quiet footer under the sheet */
    if (foot) { foot.hidden = false; if (!foot.firstChild) foot.append(btn(tr('Done'), () => { commit(); done(); api.render(true); api.focus(); }, { class: 'lb quiet', 'data-act': 'done' })); }
  }
  /* the grid gives the two places (the bar above the sheet, the rows inside it) and its own calls */
  function mount(a, places) {
    api = a; lab = places.rows; bar = places.bar; strip = places.strip || null; foot = places.foot || null;
    if (strip) { strip.setAttribute('aria-label', tr('Show the questions')); strip.title = tr('Show the questions'); strip.addEventListener('click', unfold); }
    for (const k of ['pointerdown', 'focusin', 'change']) lab.addEventListener(k, engage);
    for (const k of ['paste', 'copy', 'cut', 'pointerdown', 'dblclick']) lab.addEventListener(k, e => e.stopPropagation());
    /* a click under a column, in its label cells, opens that column too (Daniel, 27 Nov 2026: "they can click under
       the different rows and say what was different"); with Ctrl it selects it. While the right panel, on view, asks
       the user to point at columns, the click is the panel's answer instead, exactly as a click on that column's
       title is (plain, or with Ctrl or Cmd), and the column is not opened (decided 28 Nov 2026, scope page Q143 c;
       not Daniel's words). The boxes of the open column always keep working. */
    lab.addEventListener('click', e => { const c = closedCell(e); if (!c) return; const mod = e.ctrlKey || e.metaKey; if (asking()) { root.TallyPanel.pickTitle(+c.dataset.c, mod); return; } pick(+c.dataset.c, mod); });
    /* click anywhere outside the column header label area -> commit and collapse automatically */
    if (root.document && !mount.boundAway) {
      mount.boundAway = true;
      document.addEventListener('pointerdown', e => {
        const target = e.target;
        if (menuEl && !(target && target.closest && target.closest('.lmenu, .lpick, .lpop'))) closeMenu();
        const t = table();
        if (!rowsOn(t)) return;
        if (target && target.closest && target.closest('.glab, .ghead, .glbar, .glfoot, .lpop, .lmenu, .lsug, .tfb, .rb-labels')) return;
        closeMenu();
        hideInfo(true);
        commit();
        done();
        if (api && api.render) api.render(true);
      });
    }
  }
  /* a double-click on a column title (grid.js) or clicking Label headers on the ribbon: close if open, else open on column c */
  function toggle(c, t) {
    const tbl = t || table();
    if (rowsOn(tbl)) { closeMenu(); hideInfo(true); commit(); done(); if (api && api.render) api.render(true); return false; }
    start(c);
    if (api && api.render) api.render(true);
    return true;
  }
  root.TallyLabels = { mount, start, enter, done, reset, pick, draw, drawBar, corner, rowsOn, barOn, copyAll, copySelected, toggle,
    folded: () => st.fold, unfold,
    state: () => ({ active: st.active, open: st.open, picked: [...st.picked].sort((a, b) => a - b), ticks: Object.assign({}, ticks()) }),
    /* for checks without a page: the tick is set and put with the sheet's details; a box on the page also tells the grid, which saves */
    setTick: (k, on) => { if (!Object.prototype.hasOwnProperty.call(ticks(), k)) return; ticks()[k] = !!on; keepTicks(true); },
    GUTTER, OPEN, isOpen: c => st.active && st.open === c, isPicked: c => st.picked.has(c) };
})(typeof globalThis !== 'undefined' ? globalThis : this);
