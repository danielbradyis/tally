/* Tally Report and Supplementary information (Oscail Institute), design round 20 (released to build by Daniel, 22 Nov
   2026: "Release round 20 figures and report to build."): S-1 report, S-9 supplementary information, S-1p and S-9p
   their A4 pages. Every word and number comes from the text engine (TallyReportWriter), fed with the engine's results
   (TallyEngine through TallyEngineAdapter, one run per measure); nothing is computed or typed here. Every run of text
   is put on the page with textContent, never as markup (AGENTS.md rule 6).
   A link #example=silkworm-diets&page=report (or si, report-a4, si-a4) opens the trial study on that tab; both values are checked
   against fixed lists and anything else is ignored.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const UI = root.UI || {}, el = (...a) => UI.el(...a), tr = (...a) => root.TALLY_T.tr(...a);
  const ic = (n, cls) => el('span', { class: 'i' + (cls ? ' ' + cls : ''), svg: root.TallyIcons.svg(n) });
  const TABS = ['report', 'si', 'arrive'];
  let state = { pid: null, tab: 'report' };

  function render(host, ctx) {
    const p = ctx.project; if (!p) return;
    /* Descriptives (descriptives.js): Methods, Results, Table 1 and Figure 1, with Copy and Word */
    if (root.TallyDescriptives && root.TallyDescriptives.active(p)) { root.TallyDescriptives.reportPage(host, ctx); return; }
    if (root.TallySheetChecks && root.TallySheetChecks.active(p)) { root.TallySheetChecks.reportPage(host, ctx); return; }
    if (state.pid !== p.id || state.pendingTab) state = { pid: p.id, tab: state.pendingTab || 'report', a4: !!state.pendingA4, page: 0 };
    const tab = (id, name) => el('button', { type: 'button', role: 'tab', class: id === state.tab ? 'on' : '', 'aria-selected': String(id === state.tab),
      onclick: () => { state.tab = id; state.page = 0; if (id === 'arrive') state.a4 = false; render(host, ctx); } }, name);
    const tabs = el('div', { class: 'rp-tabs', role: 'tablist' }, tab('report', tr('Report')), tab('si', tr('Supplementary information')),
      root.TallyArriveExport ? tab('arrive', 'ARRIVE 2.0') : null);
    const body = el('div', { class: 'rp-body' });
    const again = () => render(host, ctx);
    if (state.a4) {
      /* S-1p, S-9p: the A4 pages, with Print, Save as PDF and Word */
      const count = el('span', { class: 'rp-count' });
      const q = (name, fn, act) => el('button', { type: 'button', class: 'btn q', 'data-act': act || null, onclick: fn }, name);
      host.replaceChildren(el('div', { class: 'pg rp a4' },
        el('div', { class: 'rp-tabrow' }, tabs,
          el('div', { class: 'rp-pbar' }, count,
            el('div', { class: 'rp-acts' },
              q(tr('Print'), () => print(), 'print'),
              q(tr('Save as PDF'), () => { ctx.A.say(tr('Choose "Save as PDF" in the print window.'), 'info'); print(); }, 'print'),
              q(tr('Word (.docx)'), () => word(ctx, again)),
              q(tr('Close'), () => { state.a4 = false; again(); })))),
        body));
      fillA4(body, ctx, count, again);
      return;
    }
    host.replaceChildren(el('div', { class: 'pg rp' + (state.tab === 'si' ? ' si' : '') },
      el('div', { class: 'rp-hd' },
        el('h1', { text: p.name }),
        p.dataNotIncluded ? el('span', { class: 'rp-note', text: tr('Data not included') }) : null,
        el('div', { class: 'rp-acts' },
          state.tab === 'arrive' ? null : el('button', { type: 'button', class: 'btn', onclick: () => copy(ctx) }, ic('copy'), tr('Copy')),
          state.tab === 'arrive' ? null : el('button', { type: 'button', class: 'btn primary', onclick: () => { state.a4 = true; state.page = 0; again(); } }, ic('export'), tr('Export')))),
      tabs, body));
    fill(body, ctx);
  }
  function print() {
    document.body.classList.add('rp-printing');
    const done = () => { document.body.classList.remove('rp-printing'); root.removeEventListener('afterprint', done); };
    root.addEventListener('afterprint', done);
    root.print();
    setTimeout(done, 1000);
  }
  /* the disclosure of a sealed plan (row 5.18; report-writer.js disclosure): the plan's own analysis and confirmatory family, read from the sealed
     record's answers as the Result page reads them, against the analyses run (p.runs). No sealed plan, no disclosure. */
  function plannedUnitsOf(a) {
    if (!a || typeof a !== 'object') return {};
    const TP = root.TallyPlan;
    const holderUnit = !!(TP && TP.unitIsHolder && TP.unitIsHolder(a));
    const perHolder = Number(a.per);
    const subj = TP && TP.subj ? TP.subj(a) : null;
    if (a.n != null && /^\d+$/.test(String(a.n).trim()) && Number(a.n) >= 1) {
      const n = Number(a.n);
      return {
        plannedN: n,
        plannedUnit: holderUnit && TP && TP.holdersName ? (n === 1 ? TP.holderName(a) : TP.holdersName(a)) : (subj ? (n === 1 ? subj.one : subj.many) : ''),
        plannedSubjects: holderUnit && Number.isFinite(perHolder) && perHolder >= 2 ? n * perHolder : undefined,
        subjectUnit: subj ? subj.many : '',
      };
    }
    const tot = Number(a.total);
    const k = Array.isArray(a.groups) && a.groups.length >= 1 ? a.groups.length : 0;
    if (Number.isFinite(tot) && tot >= 1 && k >= 1) {
      const subjPer = Math.round(tot / k);
      if (holderUnit && Number.isFinite(perHolder) && perHolder >= 2) {
        const holdPer = Math.round(tot / (k * perHolder));
        if (holdPer >= 1) {
          return {
            plannedN: holdPer,
            plannedUnit: TP && TP.holdersName ? (holdPer === 1 ? TP.holderName(a) : TP.holdersName(a)) : tr('cages'),
            plannedSubjects: subjPer >= 1 ? subjPer : undefined,
            subjectUnit: subj ? subj.many : '',
          };
        }
      }
      if (subjPer >= 1) return { plannedN: subjPer, plannedUnit: subj ? (subjPer === 1 ? subj.one : subj.many) : '' };
    }
    return {};
  }
  function plannedNOf(a) { return plannedUnitsOf(a).plannedN; }
  function disclosureOf(p, c, W) {
    const S = p.plan && p.plan.sealed, TP = root.TallyPlan;
    if (!S || !S.record || !S.record.answers || !TP || !TP.analysis || !TP.family || !W.disclosure) return null;
    const an = TP.analysis(S.record.answers), first = c.results && c.plan.measures.length ? c.results[c.plan.measures[0].key] : null;
    const gs = first && first.input && Array.isArray(first.input.groups) ? first.input.groups.map(g => String(g.name)) : [];
    const prim = c.plan.measures.find(m => m.key === c.plan.primary);
    const pu = plannedUnitsOf(S.record.answers);
    const lm = first && first.unit && Number.isInteger(first.unit.leftMissing) ? first.unit.leftMissing : 0;
    return W.disclosure({ sealed: Object.assign({ at: S.at, dataEntered: S.record.dataEntered ?? null }, pu), measures: (c.data.measured && c.data.measured.length ? c.data.measured : c.plan.measures.map(m => m.name)),
      primary: prim ? prim.name : '', groups: gs, leftOut: c.data.leftOut, ledgers: c.data.ledgers, leftMissing: lm, runs: c.data.runs,
      planned: an ? { id: an.id, via: an.via, pairs: an.pairs, control: an.control || '', family: TP.family(an) } : {} });
  }
  /* the documents, worked out once per project and datasheet (the engine is run again only when the sheet changed) */
  const cache = { key: null, doc: null };
  async function docs(p) {
    const t = root.TallyApp.table();
    const sh = t && t.meta && t.meta.labels && t.meta.labels.sheet;
    const sheetSig = sh ? JSON.stringify({ tc: sh.timeCourse || null, rel: sh.relate || null, left: sh.left || null }) : '';
    const key = p.id + '\u0000' + (p.sheet && p.sheet.csv || '') + '\u0000' + sheetSig + '\u0000' + JSON.stringify(p.plan || {}) + '\u0000' + JSON.stringify(p.runs || []) + '\u0000' + JSON.stringify(p.figures || null) + '\u0000' + (p.result && p.result.noteOff ? 'noteoff' : '');
    /* a renamed project, author, column name or unit exports fresh text, never the cached one (B5) */
    const extra = '\u0000' + String(p.name || '') + '\u0000' + String((p.plan && p.plan.answers && (p.plan.answers.author || p.plan.answers.person)) || '') + '\u0000' + JSON.stringify(t && t.cols ? t.cols.map(c => c.name) : null) + JSON.stringify(t && t.meta ? [t.meta.cols, t.meta.labels] : null);
    if (cache.key === key + extra && cache.doc) return cache.doc;
    const A = await root.TallyEngine.ready;
    /* the sealed plan checked against its fingerprint before a family reads its marks (families/padjust.js checkSeal, via result.js; fix round 1 of job stats-g5-s1) */
    { const w = root.TallyResult && root.TallyResult.sealWait ? root.TallyResult.sealWait(p) : null; if (w) await w; }
    const c = await compute(t, p, A, root.TallyEngineAdapter, root.TallySheet);
    const W = root.TallyReportWriter;
    const doc = c.reason ? c : { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
    if (!c.reason) { const dl = disclosureOf(p, c, W); if (dl) doc.report.sections.push(dl); }
    cache.key = key + extra; cache.doc = doc;
    return doc;
  }
  /* the words of the hand-over's warnings and of its refusal of one unit a group are the engine adapter's, shared with the Result page */
  /* a test in a sentence by its name ("Permutation test"), never its internal id; an id Tally does not know is shown as it is (trial-gaps a, 5 Dec 2026) */
  const decimalsOf = (X, t, j) => (root.TallyResultFamilies && root.TallyResultFamilies.places ? root.TallyResultFamilies.places(X, t, j) : X.decimals(t, j));   /* counts 4e-3 as 3 decimals (registry.js; trial-gaps c) */
  const shownName = (Fam, id) => { const n = Fam && Fam.testName ? Fam.testName(id) : null; return n ? tr(n) : String(id).slice(0, 40); };
  const SAY = () => root.TallyEngineAdapter || (typeof require === 'function' ? require('./engine-adapter.js') : {});
  /* the hand-over's warnings of how the study was run, one plain line each, above the report (as the Result page says them) */
  /* {one} and {many} in a warning: the plan's noun, as the Result page says it (plan.js subj; G13-S1 fix round 1) */
  const nounOf = d => { const u = d.inputs && d.inputs.plan && d.inputs.plan.unit; return u && u.one ? { one: u.one, many: u.many } : root.TallyPlan ? root.TallyPlan.subj({}) : { one: tr('unit'), many: tr('units') }; };
  const warnLines = d => ((d.inputs && d.inputs.warnings) || []).map(c => el('p', { class: 'warnline', 'data-warn': c, text: tr(SAY().warningWords[c], nounOf(d)) }))
    .concat(((d.inputs && d.inputs.notes) || []).map(c => el('p', { class: 'noteline', 'data-note': c, text: tr(SAY().noteWords[c]) })));
  /* the same lines as text, for the copy and the Word file, so that neither loses what the page says (job polish-1, 28 Nov 2026) */
  /* a test picked from the list of tests (result.js: the result keeps tallysChoice, what Tally's choice was) is reported as it was run, while
     Tally's choice is what it was then; the hand-over reads the plan's answers with the picked test in place of the plan's own (result.js choiceFor) */
  const pickedOf = (p, an) => { const R = p.result; return R && R.ok && R.tallysChoice && (!an || (R.tallysChoice.id || null) === (an.id || null)) ? Object.assign({ id: R.tallysChoice.id || null, name: String(R.tallysChoice.name || '') }, weakerOf(p, R)) : undefined; };
  /* the note of a test that is not Tally's choice (test-list.js weakerNote), unless the user removed it on the Result page */
  const weakerOf = (p, R) => { const tc = R.tallysChoice, TL = root.TallyTestList; if (R.noteOff || !tc || !tc.id || !TL || !TL.weakerNote || !root.TallyPlan) return {};
    const sj = root.TallyPlan.subj(p.plan.answers), w = TL.weakerNote(tc.id, tc.name, { many: sj.many, one: sj.one, k: R.data && R.data.order ? R.data.order.length : undefined }, tr); return w ? { note: w } : {}; };
  /* several results: the main result's own choice (qflow.js several), which the hand-over runs; the whole plan is not one test */
  /* the parts picked on the "You chose" page with no plan's choice to keep them (result.js picksOf, job stats-g3-s2) are read with every choice */
  const chosenFor = (p, tid, fc, pk, plain, k) => Object.assign({}, root.TallyResult && root.TallyResult.picksOf ? root.TallyResult.picksOf(p, tid) : {}, chosenBase(p, tid, fc, pk, plain, k));   /* the plan's choice wins (fix round 1) */
  const chosenBase = (p, tid, fc, pk, plain, k) => (fc && fc.id === tid ? (fc.family && fc.several && fc.several.items[0] && fc.several.items[0].choice ? fc.several.items[0].choice : fc) : pk && root.TallyResult && root.TallyResult.choiceFor ? root.TallyResult.choiceFor(p, tid, k) : plain);
  const sayLines = d => ((d.inputs && d.inputs.warnings) || []).map(c => tr(SAY().warningWords[c], nounOf(d))).concat(((d.inputs && d.inputs.notes) || []).map(c => tr(SAY().noteWords[c])));
  function fillArrive(body, ctx) {
    const AX = root.TallyArriveExport, p = ctx.project;
    if (!AX) return body.replaceChildren(el('p', { class: 'noteline', text: tr('ARRIVE 2.0 export is not available in this build.') }));
    const want = state.tab;
    AX.rowsFor(p).then(r => {
      if (want !== state.tab || !body.isConnected) return;
      const rows = (r && Array.isArray(r.rows)) ? r.rows : [];
      const n = AX.count(rows), meta = { name: p.name };
      const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const save = async (what, mime, data) => {
        try { await ctx.A.saveFile(AX.fileName(p, what), data, mime); }
        catch (x) { ctx.A.say(tr('Could not save the file: {m}', { m: (x && x.message) || String(x) }), 'error'); }
      };
      const bar = el('div', { class: 'rp-arrive-bar' },
        el('div', { class: 'rp-arrive-meta' },
          el('strong', { text: tr('ARRIVE 2.0 checklist') }),
          el('span', { class: 'rp-arrive-cnt', text: tr('{a} of {b} items stated', { a: n.done, b: n.total }) })),
        el('div', { class: 'rp-arrive-btns' },
          el('button', { type: 'button', class: 'btn primary', onclick: () => save(tr('ARRIVE 2.0 checklist') + '.docx', DOCX, root.TallyReportDocx.build(AX.blocks(rows, meta), { title: p.name })), text: tr('Word (.docx)') }),
          el('button', { type: 'button', class: 'btn', onclick: () => save(tr('ARRIVE 2.0 checklist') + '.csv', 'text/csv', new TextEncoder().encode('\ufeff' + AX.csv(rows))), text: tr('CSV') }),
          el('button', { type: 'button', class: 'btn', onclick: () => save(tr('Ethical statement') + '.docx', DOCX, root.TallyReportDocx.build(AX.ethicsBlocks(rows, meta), { title: p.name })), text: tr('Ethics statement (.docx)') }),
          ctx.go ? el('button', { type: 'button', class: 'btn', onclick: () => ctx.go('plan'), text: tr('Edit plan') }) : null));
      const tbl = el('table', { class: 'rtab rp-arrive-tbl' },
        el('thead', {}, el('tr', {},
          el('th', { text: tr('Item') }),
          el('th', { text: tr('Topic') }),
          el('th', { text: tr('Status') }),
          el('th', { text: tr('Recorded answer') }))),
        el('tbody', {}, ...rows.map(x => el('tr', { class: x.status === 'missing' ? 'is-missing' : (x.status === 'partly' ? 'is-partly' : 'is-filled') },
          el('td', { class: 'ari', text: x.id }),
          el('td', { class: 'art', text: x.title + (x.sub ? ': ' + x.sub : '') }),
          el('td', { class: 'ars' }, el('span', { class: 'rp-arbadge ' + (x.status || 'missing'), text: x.status === 'filled' ? tr('Stated') : x.status === 'partly' ? tr('Partly stated') : tr('Not stated') })),
          el('td', { class: 'arx', text: AX.said(x) })))));
      const foot = el('p', { class: 'noteline', text: tr('Checklist items: the ARRIVE guidelines 2.0, Percie du Sert N, et al. (2020) PLOS Biology 18(7): e3000410. Anything Tally cannot confirm from your plan or analysis is marked "Not stated".') });
      body.replaceChildren(el('div', { class: 'rp-arrive', 'data-arrive-panel': '1' }, bar, tbl, foot));
    }, x => body.replaceChildren(el('p', { class: 'qerr', text: tr('Could not build the ARRIVE 2.0 checklist: {m}', { m: (x && x.message) || String(x) }) })));
  }
  function fill(body, ctx) {
    body.replaceChildren(el('p', { class: 'rp-wait', role: 'status', text: tr('Working…') }));
    const want = state.tab;
    if (want === 'arrive') { fillArrive(body, ctx); return; }
    docs(ctx.project).then(d => {
      if (want !== state.tab || !body.isConnected) return;
      if (d.reason) return body.replaceChildren(...reasonView(d, ctx.project));
      body.replaceChildren(...warnLines(d), want === 'si' ? siView(d) : reportView(d));
    }, x => body.replaceChildren(el('p', { class: 'qerr', text: tr('Could not write the report: {m}', { m: (x && x.message) || String(x) }) })));
  }

  /* rich text from the writer: a string, or runs ({ text, italic } or { text, bold }); always as text, never markup */
  function runs(x) {
    if (x == null) return [];
    if (typeof x === 'string') return [x];
    if (Array.isArray(x)) return x.flatMap(runs);
    const t = String(x.text != null ? x.text : x.italic != null ? x.italic : '');
    /* formatted words from the figure page (Part B: the format bar): underline, strikethrough, super and subscript, colour and size too */
    if (x.underline || x.strike || x.sup || x.sub || x.colour || x.size || (x.bold && x.italic === true)) {
      let n = t;
      for (const [k, tag] of [['bold', 'b'], ['italic', 'i'], ['underline', 'u'], ['strike', 's'], ['sup', 'sup'], ['sub', 'sub']]) if (x[k] === true) { const w = el(tag, {}); if (typeof n === 'string') w.textContent = n; else w.appendChild(n); n = w; }
      if ((typeof x.colour === 'string' && /^#[0-9a-f]{6}$/i.test(x.colour)) || x.size > 0) { const w = el('span', {}); if (typeof n === 'string') w.textContent = n; else w.appendChild(n); if (x.colour) w.style.color = x.colour; if (x.size > 0) w.style.fontSize = (x.size / 10) + 'em'; n = w; }
      return [n];
    }
    return [x.bold ? el('b', { text: t }) : (x.italic === true || x.italic != null) ? el('i', { text: t }) : t];
  }
  const para = (x, cls) => el('p', cls ? { class: cls } : {}, runs(x));
  function overRow(t) {
    if (!Array.isArray(t.over) || !t.over.length) return null;
    const cells = []; let at = 0;
    for (const [label, from, n] of t.over) { if (from > at) cells.push(el('th', { colspan: String(from - at) })); cells.push(el('th', { colspan: String(n), class: 'over', scope: 'colgroup' }, runs(label))); at = from + n; }
    if (at < t.columns.length) cells.push(el('th', { colspan: String(t.columns.length - at) }));
    return el('tr', { class: 'over' }, cells);
  }
  function table(t, cls, label) {
    return el('table', cls ? { class: cls } : {}, ...(label ? [el('caption', { class: 'tnum' }, el('b', { text: label }), ...(t.title ? [' ' + t.title] : []))] : []),   /* its number above it (Part B) */
      /* an optional heading over some columns (t.over: [[label, first column, how many]]; the MMRM's correlations, fix round 1 of job stats-g7-s2) */
      el('thead', {}, overRow(t), el('tr', {}, t.columns.map(c => el('th', {}, runs(c))))),
      /* a measure's own row (Table 2's blocks, 5 Dec 2026): its name and unit across the table */
      el('tbody', {}, t.rows.map((r, k) => (t.groups && t.groups.includes(k) ? el('tr', { class: 'tgrp' }, el('td', { colspan: String(t.columns.length) }, runs(r[0])))
        : el('tr', {}, r.map(v => el('td', typeof v === 'string' && v.includes(' / ') ? { class: 'pair' } : {}, runs(v))))))));   /* a pair of values ("a / b") may wrap so a wide table fits the column (14 Dec 2026) */
  }
  /* the report's sections by their id, never by place: with no sealed plan there is no Plan section (5 Dec 2026), and Background and aims may come first */
  const resultsOf = R => R.sections.find(s => s.id === 'results') || {};
  const beforeResults = R => R.sections.filter(s => s.id !== 'results' && s.id !== 'disclosure');
  const afterResults = R => R.sections.filter(s => s.id === 'disclosure');   /* the disclosure of a sealed plan (row 5.18), after the Results */
  function section(s, extra) {
    const screenOnly = s.screenOnly || [];
    return el('section', { class: 'rs' + (extra ? ' ' + extra : '') }, el('h2', { text: s.heading }),
      (s.paragraphs || []).map((x, i) => para(x, screenOnly.includes(i) ? 'screen-only' : '')));
  }

  /* Figure 1: one panel per measure, side by side, x axes lined up (F.panel.quick); every value from the engine's input */
  const LETTERS = { start: 'A', size: 10, bold: true };
  function figure1(d, pageW) {
    const F = root.TallyFigures;
    if (!F || !F.make || !F.panel) return { ok: false, reason: tr('The figure code is not in this page.') };
    if (!F.make.preset && root.TALLY_FIGURE_PRESET) F.make.preset = root.TALLY_FIGURE_PRESET;
    /* a rank test's report gives medians, so its figure is the box graph (median, quartiles, every value), not the mean
       and its CI. (The dots graph can mark the median, but F.make hands no such option on: figures/figure.js.) */
    /* the brackets above the dots are the figure code's own Welch's t-test for each pair, Holm-adjusted: drawn only when
       that is the test of the report (as on the Result page), never beside another test's numbers */
    const T = d.inputs.test || {}, c = d.inputs;
    const Fam = root.TallyResultFamilies, fam = Fam && T.id ? Fam.of(T.id) : null, own = fam && fam.reportDoc;
    /* the figure as set on the Figures page, or unified time-course / grouped scatter study: drawn identically in Result, Figures, Report, Print and Word */
    const FS = c.figs, edited = FS && FS.page && F.make && root.TallyFigurePage && root.TallyFigurePage.model ? root.TallyFigurePage.model.draw(FS.page.fig, FS.page.study, F) : null;
    /* the page's caption starts with the figure's own name ("Figure 1. Height by Feed."); the report writes its own label
       "Figure 1." before every caption, so the name is taken off here, or the reader sees "Figure 1. Figure 1." (fix round, 1 Dec 2026) */
    const trimmed = (r, fig) => {
      const nm = String(fig && fig.name || ''), cap = Array.isArray(r.caption) ? r.caption.slice() : r.caption;
      if (nm && Array.isArray(cap) && cap[0] && typeof cap[0].text === 'string' && cap[0].text.startsWith(nm + '. ')) cap[0] = Object.assign({}, cap[0], { text: cap[0].text.slice(nm.length + 2) });
      return Object.assign(r, { caption: cap, page: { w: r.w, h: r.h } });
    };
    if (edited && edited.ok) {
      /* every other figure of the analysis, drawn with the same shared style (Daniel, 4 Dec 2026): report, Print and Word show them all */
      /* in the order the Figures page holds them (FS.page.all; Part B numbering), each with its id for the citations */
      const list = Array.isArray(FS.page.all) && FS.page.all.length ? FS.page.all : [FS.page.fig].concat(FS.page.others || []);
      const drawn = list.map(f => { const r = f === FS.page.fig ? edited : root.TallyFigurePage.model.draw(f, FS.page.study, F); return r && r.ok ? Object.assign(trimmed(r, f), { id: f.id }) : null; }).filter(Boolean);
      const isTimeCourseFig = !!(FS.page.study && FS.page.study.timeCourse);
      const two = !isTimeCourseFig && drawn.length && !drawn.some(x => x.id === 'figure-2') ? diffFigure(F, fam, c, pageW || 183, null) : null;
      if (two) drawn.push(two);
      return Object.assign(drawn[0], drawn.length > 1 ? { more: drawn.slice(1) } : null);
    }
    /* a family with its own report draws its own Figure 1 (families/registry.js, reportDoc.draw) */
    if (own) return own.draw(c, pageW || 183, { tr, root, panel: items => panelOf(F, items, pageW || 183) });   /* panel: a family that draws another family's figure (families/survivaltests.js) sets it out as that family does */
    /* a family whose input is not groups (two factors, a correlation) draws its own Figure 1, the Result page's (report.draw);
       the page hands it its panel, so its figure is set out as every other (figures/panel.js) */
    if (fam && fam.report && fam.report.draw) return fam.report.draw(c, pageW || 183, { tr, root, panel: items => panelOf(F, items, pageW || 183) });
    /* any other result without groups of values: no figure, said in plain words, never a crash */
    if (!c.plan.measures.length || !c.plan.measures.every(m => c.results[m.key] && c.results[m.key].input && Array.isArray(c.results[m.key].input.groups)))
      return { ok: false, reason: tr('no figure is drawn for this test') };
    const { welchPairs, rank, pairs, median, unitLines } = figureOf(T, c), log = ['logpairedt', 'logrmanova', 'logxover', 'logwelch', 'logwelchanova'].includes(T.id);
    /* a figure drawn from the analysis starts from the person's default style, when there is one (figure-page/looks.js mine) */
    const MINE = root.TallyFigurePage && root.TallyFigurePage.mine && root.TallyFigurePage.mine.forReport(root.TallyFigurePage.mine.read((() => { try { return root.localStorage; } catch { return null; } })()));
    const RF = root.TallyResultFamilies || (typeof require === 'function' ? require('./families/registry.js') : null);
    const items = c.plan.measures.map(m => ({ description: unitLines && !pairs && RF && RF.joinedLook ? Object.assign(RF.joinedLook(median, c.results[m.key].input.groups.map(g => g.name), log), { size: { h: 70, groupWidth: RF.joinedLook(median, c.results[m.key].input.groups.map(g => g.name), log).size.groupWidth } })   /* the Result page's look: exact points, bold mean mark, no interval (7 Dec 2026) */
      : Object.assign({ graph: pairs ? 'pairs' : rank && !median ? 'box' : 'dots', key: { show: false }, size: { h: 70 } }, median ? { average: 'median' } : log ? { average: 'geometric', intervals: 'none' } : {}, unitLines ? { unitLines: true } : {}, welchPairs ? {} : { comparisons: 'none' }),
      data: { groups: c.results[m.key].input.groups.map(g => ({ name: g.name, values: g.values.slice() })), yTitle: m.unit ? tr('{name} ({unit})', { name: m.name, unit: m.unit }) : m.name, ...(c.xTitle ? { xTitle: c.xTitle } : {}) } }));
    /* the layout chosen on the Result page (figure-layouts.js): the same values grouped by another column, no brackets (the test compared the main groups) */
    const FL = root.TallyFigureLayouts || (typeof require === 'function' ? require('./figure-layouts.js') : null), m0 = c.plan.measures[0];
    let caption = null;
    if (FS && FS.layout && FS.layout !== 'group' && FS.res && FL && items.length === 1 && !pairs && (FS.res.measureCol === undefined || m0.col === undefined || FS.res.measureCol === m0.col)) {
      const l = FL.layouts(FS.res, c.results[m0.key].input.groups).find(x => x.id === FS.layout);
      if (l && l.id !== 'group') {
        items[0].data.groups = l.groups; items[0].description = Object.assign({}, items[0].description, { comparisons: 'none' });
        const u = c.plan.unit || {};
        caption = FL.caption(l, items[0].data.yTitle, u.one || tr('unit'), u.many || tr('units'));
      }
    }
    const J = MINE && MINE.journal && root.TallyFigurePage.model.journals().find(x => x.id === MINE.journal) || null;
    if (MINE) for (const it of items) it.description = Object.assign({}, MINE.d, it.description, MINE.d.points ? { points: Object.assign({}, MINE.d.points, it.description.points) } : null);
    const before = F.make.preset;
    if (J) F.make.preset = J;
    let made;
    try { made = panelOf(F, items, pageW || 183, MINE); } finally { F.make.preset = before; }
    const fig2 = made.ok && !caption ? diffFigure(F, fam, c, pageW || 183, MINE) : null;   /* Figure 2: the paired difference panel, as on the Result page (7 Dec 2026) */
    return Object.assign(made, caption && made.ok ? { caption } : null, fig2 ? { more: [fig2] } : null);
  }
  /* a family's second figure (families/*.js report.diffFigure): the Result page's Figure 2, one source; { item, caption } is drawn as a page of its own, { ok, svg, page, caption } is drawn already */
  function diffFigure(F, fam, c, pageW, mine) {
    const h = fam && fam.report && fam.report.diffFigure, x = h ? h(c, pageW, { tr, root }) : null;
    if (!x) return null;
    const r = x.item ? panelOf(F, [x.item], pageW, mine) : x;
    return r && r.ok ? Object.assign({}, r, { id: 'figure-2', caption: x.caption }) : null;
  }
  function panelOf(F, items, pageW, mine) {
    /* titleFit 'wrap': a long axis title is wrapped, never cut off, as on the Figures page (figure-page/page-model.js) and the
       Result page (job text-fixes, 2 Dec 2026: the one-pager sheets had this only for themselves) */
    /* the Figures page's own text sizes (page-model.js TALLY_STYLE: numbers 9 pt, group names 8 pt, titles 10 pt), P at the size of the numbers (Daniel,
       5 Dec 2026: "The p-value sizes are huge, so make it that size"); the person's default style over them */
    const TS = root.TallyFigurePage && root.TallyFigurePage.model && root.TallyFigurePage.model.TALLY_STYLE, text = TS ? { tick: TS.tick, group: TS.group, title: TS.title, p: TS.p } : { tick: 9, group: 8, title: 10, p: 9 };
    const big = { page: { w: pageW, h: 297 }, margins: { top: 1, right: 0, bottom: 0, left: 0 }, letters: Object.assign({}, items.length > 1 ? LETTERS : Object.assign({}, LETTERS, { on: false }), mine && mine.letterSize ? { size: mine.letterSize } : null), style: Object.assign({ titleFit: 'wrap', text }, mine ? mine.style : null) };   /* one figure: no panel letter */
    /* every panel at the same text sizes, the figure's style (review, 5 Dec 2026: panel A was drawn at 8 pt beside B at 12 pt): the y titles
       at one size, the smallest any panel needs to fit its axis, as on the Figures page (page-model.js drawIn); then no panel shrinks its
       own numbers to follow its title */
    if (items.length > 1 && F.panel.DEFAULTS && F.panel.styled) {
      const D = F.panel.DEFAULTS.style, st = Object.assign({}, D, big.style), t0 = typeof st.text === 'number' ? { tick: st.text, group: st.text, title: st.text, p: st.text } : Object.assign({}, D.text, st.text);
      const sizeIn = (svg, el) => { const m = new RegExp('<g data-el="' + el + '"[^>]*>[\\s\\S]*?font-size="([\\d.]+)"').exec(svg || ''); return m ? Number(m[1]) : null; };
      /* measured again with the sizes found until no panel shrinks further (a title given a smaller size may wrap and shrink once more) */
      let t = t0;
      for (let round = 0; round < 4; round++) {
        const each = items.map(it => { const r = F.make(F.panel.styled(it.description, Object.assign({}, st, { text: t })), it.data); return r && r.ok ? { tick: sizeIn(r.svg, 'y-labels'), group: sizeIn(r.svg, 'x-labels'), title: r.yTitle && r.yTitle.size > 0 ? r.yTitle.size : sizeIn(r.svg, 'y-title') } : null; }).filter(Boolean);
        const least = k => { const v = each.map(x => x[k]).filter(n => n > 0); return v.length ? Math.min(t[k], ...v) : t[k]; };
        const next = Object.assign({}, t, { tick: least('tick'), group: least('group'), title: least('title') });
        if (!each.length || (next.tick === t.tick && next.group === t.group && next.title === t.title)) break;
        t = next;
      }
      big.style = Object.assign({}, big.style, { text: Object.assign({}, t, { p: t.tick }) });   /* P at the size of the numbers */
    }
    let placed;
    if (items.length === 1) placed = [Object.assign({}, items[0], { cell: { col: 0, row: 0, cols: Math.floor(pageW / 10), rows: 29 } })];
    else {
      const kind = items.length === 2 ? '1x2' : items.length === 3 ? '1x3' : items.length === 4 ? '2x2' : '2x3';
      const q = F.panel.quick(big, items.slice(0, 6), kind, 6);
      if (!q.ok) return q;
      placed = items.slice(0, 6).map((it, i) => Object.assign({}, it, { cell: q.cells[i], shift: q.shifts[i] }));
    }
    const first = F.panel(big, placed);
    if (!first.ok) return first;
    const bottom = Math.max(...first.items.filter(i => i.ok).map(i => i.y + i.h)), right = Math.max(...first.items.filter(i => i.ok).map(i => i.x + i.w));
    /* the figure code refuses a page under 50 mm (figures/panel.js check): a small figure (two groups with short names) sits on a page of 50 mm at least */
    const page = { w: Math.max(50, Math.ceil(Math.min(pageW, right + 1))), h: Math.max(50, Math.ceil(bottom + 1)) };
    const layout = Object.assign({}, big, { page }), G = F.panel.grid(layout);
    if (!G) return { ok: false, reason: 'bad-page' };
    /* the same places on a page cut to the figures: the squares are cut to the page, the figures keep their size */
    const cut = placed.map(it => Object.assign({}, it, { cell: { col: Math.min(it.cell.col, G.cols - 1), row: Math.min(it.cell.row, G.rows - 1),
      cols: Math.max(1, Math.min(it.cell.cols, G.cols - Math.min(it.cell.col, G.cols - 1))), rows: Math.max(1, Math.min(it.cell.rows, G.rows - Math.min(it.cell.row, G.rows - 1))) } }));
    const r = F.panel(layout, cut);
    return r.ok ? Object.assign(r, { page, layout, placed: cut }) : r;
  }
  /* the kind of Figure 1 and its brackets are the test's family's (families/registry.js, report.figure); a test without
     words takes those of the family of plans made before the question flow, as the page always did */
  function figureOf(T, c) {
    const R = root.TallyResultFamilies || (typeof require === 'function' ? require('./families/registry.js') : null), m = c.plan.measures[0];
    const k = m && c.results[m.key] && c.results[m.key].input && Array.isArray(c.results[m.key].input.groups) ? c.results[m.key].input.groups.length : 0;
    const F = R && ((T.id && R.of(T.id)) || R.of(R.oldPlan(k)));
    return F && F.report && F.report.figure ? F.report.figure(T) : { welchPairs: false, rank: false };
  }
  /* Figure and Table numbers (Part B, must-have 5; Foli FM-16): numbered in the order the results text first cites them,
     the rest after in the order they stand, so moving a figure renumbers it; the same numbers on screen, in Print and in
     Word. A citation is a run { cite: [{ ref: 'figure' | 'table', id }] }, written out as "Figures 1 and 2; Table 1". */
  function numbering(paragraphs, figs, tables) {
    const order = { figure: [], table: [] }, see = c => { if (c && order[c.ref] && !order[c.ref].includes(c.id)) order[c.ref].push(c.id); };
    (function walk(x) { if (Array.isArray(x)) x.forEach(walk); else if (x && Array.isArray(x.cite)) x.cite.forEach(see); })(paragraphs);
    figs.forEach(f => see({ ref: 'figure', id: f.id })); tables.forEach(t => see({ ref: 'table', id: t.id }));
    const n = (ref, id) => order[ref].indexOf(id) + 1;
    const words = (ref, ns) => { ns = [...new Set(ns)].filter(k => k > 0).sort((a, b) => a - b); if (!ns.length) return ''; const one = ref === 'figure' ? tr('Figure {n}', { n: ns[0] }) : tr('Table {n}', { n: ns[0] }); if (ns.length === 1) return one; const list = ns.slice(0, -1).join(', '), last = ns[ns.length - 1]; return ref === 'figure' ? tr('Figures {list} and {last}', { list, last }) : tr('Tables {list} and {last}', { list, last }); };
    const both = (a, b) => (!a || !b ? a || b : a.includes(' and ') ? tr('{a}, and {b}', { a, b }) : tr('{a} and {b}', { a, b }));
    const resolve = x => {
      if (Array.isArray(x)) return x.map(resolve);
      if (!(x && Array.isArray(x.cite))) return x;
      const [f, t] = ['figure', 'table'].map(k => words(k, x.cite.filter(c => c.ref === k).map(c => n(k, c.id))));
      return x.see ? tr('See {refs}.', { refs: both(f, t) }) : [f, t].filter(Boolean).join('; ');
    };
    return { n, resolve, label: (ref, id) => (ref === 'figure' ? tr('Figure {n}.', { n: n(ref, id) }) : tr('Table {n}.', { n: n(ref, id) })) };
  }
  /* the citation put into the results text: one short sentence at the end of its first paragraph, so the approved
     sentences before it stay word for word */
  function cited(para, list) { return list.length ? [].concat(para, [' ', { cite: list, see: true }]) : para; }
  /* the report's figures and tables with their numbers, in number order, and the results text with its citations */
  /* a legend from the Figures page names the species as the report's own legend does (report-writer.js legend; polish, 5 Dec 2026) */
  const speciesLegend = (cap, sp) => { const Wr = root.TallyReportWriter || (typeof require === 'function' ? require('./report-writer.js') : null); return sp && Wr && Wr.legend ? Wr.legend(cap, sp) : cap; };
  function laid(d, pageW) {
    const R = d.report, results = resultsOf(R), r = figure1(d, pageW);
    const figs = [r].concat(r.more || []).filter(x => !x.none).map((x, i) => ({ r: x, id: x.id || 'figure-' + (i + 1), caption: x.caption ? speciesLegend(x.caption, R.species) : R.figure.caption }));
    const tables = (results.tables || []).map((t, i) => ({ t, id: 'table-' + (i + 1) }));
    const paras = (results.paragraphs || []).slice();
    const cites = figs.filter(f => f.r.ok).map(f => ({ ref: 'figure', id: f.id })).concat(tables.map(t => ({ ref: 'table', id: t.id })));
    if (paras.length) paras[0] = cited(paras[0], cites);
    const N = numbering(paras, figs, tables);
    figs.forEach(f => { f.label = N.label('figure', f.id); }); tables.forEach(t => { t.label = N.label('table', t.id); });
    figs.sort((a, b) => N.n('figure', a.id) - N.n('figure', b.id)); tables.sort((a, b) => N.n('table', a.id) - N.n('table', b.id));
    return { figs, tables, paragraphs: paras.map(N.resolve) };
  }
  /* a table with its number above it */
  const numberedTable = (x, cls) => table(x.t, cls, x.label);
  function figureBox(r, label, caption, cls) {
    return el('figure', { class: cls || 'fgc' },
      r.ok ? el('div', { class: 'svgbox', svg: r.svg }) : el('p', { class: 'qerr', text: root.TallyResultFamilies.figureWords(r.reason, tr) }),
      el('figcaption', {}, el('b', { text: label }), ' ', runs(caption)));
  }

  /* S-1: the report on screen */
  const SCREEN_W = 150;   // mm: two panels of 70 mm height side by side, their text at its own size (5 Dec 2026)
  function reportView(d) {
    /* the figure drawn at 150 mm and shown at the box's width, so it fills its box with its text large and clear
       (Daniel, 5 Dec 2026: "make the figures in there very clear and fill that space"); Print and Word draw it at the page's 170 mm */
    const R = d.report, results = resultsOf(R), L = laid(d, SCREEN_W);
    /* Results directly under Methods, in one column, the figure beside it (Daniel, 5 Dec 2026: "The results should be written under the
       methods as well to provide it in one space"); the Results text, then its tables, each only as wide as its content, side by side where they fit */
    return el('div', { class: 'rp-report' }, R.author ? el('p', { class: 'rp-by', text: R.author }) : null,
      el('div', { class: 'rtop' },
        el('div', { class: 'rcol' }, beforeResults(R).map(s => section(s)),
          el('section', { class: 'rs res' }, el('h2', { text: results.heading }),
            L.paragraphs.map((x, i) => para(x, (results.screenOnly || []).includes(i) ? 'screen-only' : '')),
            el('div', { class: 'rtabs' }, L.tables.map((t, i) => numberedTable(t, i ? 'mt' : '')))), afterResults(R).map(s => section(s))),
        el('div', { class: 'rfigs' }, L.figs.map(f => figureBox(f.r, f.label, f.caption)))));
  }
  /* Figure S1 (S-9): (A) the numerator of the calculated measure by group, (B) numerator against denominator */
  function figureS1(d, pageW) {
    const F = root.TallyFigures, b = d.inputs.behind, c = d.inputs;
    if (!b || !F || !F.make || !F.panel || !F.relate) return null;
    if (c.plan && c.plan.nested) return null;   /* units in cages: the dots would be rows, not the unit analysed, so no caption can be true (B1) */
    if (!F.make.preset && root.TALLY_FIGURE_PRESET) F.make.preset = root.TALLY_FIGURE_PRESET;
    const t = x => (x.unit ? tr('{name} ({unit})', { name: x.name, unit: x.unit }) : x.name);
    const size = { h: 52 };
    const items = [
      { description: { graph: 'dots', key: { show: false }, comparisons: 'none', size }, data: { groups: b.groups, yTitle: t(b.a) } },
      { description: { graph: 'relate', key: { show: false }, size: { h: 60, w: 70 } }, data: { points: b.points, xTitle: t(b.b), yTitle: t(b.a) } }];
    const r = panelOf(F, items, pageW || 183);
    const n = b.groups.map(x => x.values.length), unit = c.plan.unit || {}, many = unit.many || tr('units'), one = c.plan.factor ? c.plan.factor.one : tr('group');
    const nTxt = Math.min(...n) === Math.max(...n) ? tr('n = {n} {many} per {f}', { n: n[0], many, f: one }) : tr('n = {lo} to {hi} {many} per {f}', { lo: Math.min(...n), hi: Math.max(...n), many, f: one });
    const calcM = c.plan.measures.find(x => x.key === b.measure);
    const lines = [
      [{ text: tr('Figure S1.'), bold: true }, ' ' + tr('The data behind the test.')],
      [{ text: '(A)', bold: true }, ' ' + tr('{a} of every {one}, by {f} ({n}). Bracket: mean and 95% CI.', { a: t(b.a), one: unit.one || tr('unit'), f: one, n: nTxt })],
      [{ text: '(B)', bold: true }, ' ' + tr('{a} against {b} for each of the {n} {many}.', { a: b.a.name, b: lower(t(b.b)), n: b.points.length, many }) +
        (calcM && calcM.define ? ' ' + tr('{name} is {define}.', { name: calcM.name, define: calcM.define }) : '')],
    ];
    return { r, lines };
  }
  function figureS1Box(f) {
    if (!f) return null;
    return el('figure', { class: 'figS1' },
      f.r.ok ? el('div', { class: 'svgbox', svg: f.r.svg }) : el('p', { class: 'qerr', text: root.TallyResultFamilies.figureWords(f.r.reason, tr) }),
      el('figcaption', {}, f.lines.map(x => el('p', {}, runs(x)))));
  }
  function dl(rows) { return el('dl', { class: 'dl' }, rows.flatMap(r => [el('dt', {}, runs(r.label)), el('dd', {}, runs(r.value))])); }
  function siSection(s) {
    return el('section', { class: 'rs' }, el('h2', { text: s.heading }),
      (s.paragraphs || []).map(x => para(x)), s.rows && s.rows.length ? dl(s.rows) : null);
  }
  /* Table S1 in two halves side by side on screen (S-9) */
  function tableS1(t) {
    if (!t) return null;
    const half = Math.ceil(t.rows.length / 2), part = rows => table({ columns: t.columns, rows });
    return el('div', { class: 'ts1' }, el('p', { class: 'ttl' }, runs(t.title)),
      el('div', { class: 'tsh' }, part(t.rows.slice(0, half)), t.rows.length > half ? part(t.rows.slice(half)) : null));
  }
  /* S-9: the supplementary information on screen */
  function siView(d) {
    const S = d.si;
    return el('div', { class: 'sicols2' },
      el('div', {}, S.sections.map(siSection)),
      el('div', { class: 'fsbox' }, figureS1Box(figureS1(d)), tableS1(S.table)));
  }
  /* ---------------- A4 pages (S-1p, S-9p) ----------------
     The page is 210 x 297 mm with 18 and 20 mm margins, drawn on screen at --mm per mm and printed at 1 mm per mm.
     Blocks (sections, figures, tables) are laid on pages in order; a block that does not fit starts the next page.
     Figures are drawn at the page's inner width (170 mm): panels run the full row (Round 22) and are never scaled
     on paper, so their text is printed at its own size. */
  const INNER = 170;
  function a4Blocks(d, tab, project) {
    const svgBox = (r, cls) => (r && r.ok ? el('div', { class: 'svgbox ' + (cls || ''), svg: r.svg, style: `width:calc(${r.page.w} * var(--mm))` }) : el('p', { class: 'qerr', text: root.TallyResultFamilies.figureWords(r ? r.reason : '', tr) }));
    if (tab === 'si') {
      const S = d.si, by = id => S.sections.find(x => x.id === id), f = figureS1(d, INNER);
      const out = [el('div', { class: 'p-head' }, el('div', { class: 'p-title', text: project.name }), el('div', { class: 'p-sub', text: S.subtitle }))];
      for (const id of ['how', 'checks', 'robust', 'effect']) if (by(id)) out.push(siSection(by(id)));
      if (f) out.push(el('div', { class: 'pfig' }, svgBox(f.r), el('div', { class: 'leg' }, f.lines.map(x => el('p', {}, runs(x))))));
      if (by('data')) out.push(siSection(by('data')));
      if (S.table) out.push(tableS1(S.table));
      if (by('software')) out.push(siSection(by('software')));
      return out;
    }
    const R = d.report, results = resultsOf(R), hide = results.screenOnly || [], L = laid(d, INNER);
    return [
      el('div', { class: 'p-head' }, el('div', { class: 'p-title', text: R.title }), R.author ? el('div', { class: 'p-by', text: R.author }) : null),
      ...beforeResults(R).map(s => section(s)),
      el('section', { class: 'rs res' }, el('h2', { text: results.heading }), L.paragraphs.filter((x, i) => !hide.includes(i)).map(x => para(x)),
        L.tables.map((t, i) => numberedTable(t, i ? 'mt' : ''))),   /* the Results text under Methods, then its tables, as on screen and in Word (5 Dec 2026) */
      ...afterResults(R).map(s => section(s)),
      el('div', { class: 'pfig' }, ...L.figs.flatMap(f => [svgBox(f.r), el('p', {}, el('b', { text: f.label }), ' ', runs(f.caption))])),
    ];
  }
  const today = () => { try { return new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
  function paginate(host, blocks, project) {
    const pages = [];
    const page = () => { if (pages.length) pages[pages.length - 1].classList.remove('on'); const content = el('div', { class: 'p-content' }), pg = el('div', { class: 'a4page on' }, content); host.append(pg); pages.push(pg); return content; };   // shown while filled, so it can be measured
    let cur = page();
    for (const b of blocks) {
      cur.append(b);
      if (cur.scrollHeight > cur.clientHeight + 1 && cur.childElementCount > 1) { b.remove(); cur = page(); cur.append(b); }
    }
    const foot = (i) => el('div', { class: 'pfoot' }, el('span', { text: project.name }),
      el('span', { text: [today(), root.Stats && root.Stats.VERSION ? tr('Tally {v}', { v: root.Stats.VERSION }) : ''].filter(Boolean).join(' · ') }),
      el('span', { text: tr('Page {i} of {n}', { i: i + 1, n: pages.length }) }));
    pages.forEach((pg, i) => pg.append(foot(i)));
    return pages;
  }
  /* a page overflows when its content box is taller or wider than the page gives it (the page is shown only while measured) */
  function pageOverflows(page) {
    const c = page && page.querySelector ? page.querySelector('.p-content') : null;
    if (!c) return false;
    const was = page.style.display; page.style.display = 'block';
    const over = c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1;
    page.style.display = was;
    return over;
  }
  function fillA4(body, ctx, count, again) {
    body.replaceChildren(el('p', { class: 'rp-wait', role: 'status', text: tr('Working…') }));
    const want = state.tab;
    docs(ctx.project).then(d => {
      if (want !== state.tab || !body.isConnected) return;
      if (d.reason) return body.replaceChildren(...reasonView(d, ctx.project));
      const strip = el('div', { class: 'rp-strip' }), desk = el('div', { class: 'rp-desk a4pages' });
      body.replaceChildren(...warnLines(d), el('div', { class: 'rp-pgrow' }, strip, desk));
      const pages = paginate(desk, a4Blocks(d, want, ctx.project), ctx.project);
      if (state.page >= pages.length) state.page = 0;
      /* a page whose content does not fit on A4 would print cut off: Print and PDF are switched off and Word, which keeps everything, stays (B6) */
      const rp = body.closest ? body.closest('.rp') : null;
      if (pages.some(pageOverflows)) {
        if (rp) { rp.dataset.overflow = '1'; rp.querySelectorAll('.rp-acts [data-act="print"]').forEach(b => { b.disabled = true; }); }
        body.prepend(el('p', { class: 'warnline rp-overflow', role: 'status', text: tr('Some content does not fit on A4. Export to Word to keep the full table.') }));
      } else if (rp) delete rp.dataset.overflow;
      const show = () => {
        pages.forEach((pg, i) => pg.classList.toggle('on', i === state.page));
        [...strip.children].forEach((t, i) => t.classList.toggle('on', i === state.page));
        count.textContent = tr('A4 · Page {i} of {n}', { i: state.page + 1, n: pages.length });
      };
      if (pages.length > 1) {
        strip.append(...pages.map((pg, i) => el('button', { type: 'button', class: 'thp', 'aria-label': tr('Page {i}', { i: i + 1 }), onclick: () => { state.page = i; show(); } },
          el('div', { class: 'thin' }, pg.cloneNode(true)), el('span', { text: String(i + 1) }))));
      } else strip.remove();
      show();
    }, x => body.replaceChildren(el('p', { class: 'qerr', text: tr('Could not write the report: {m}', { m: (x && x.message) || String(x) }) })));
    void again;
  }

  /* ---------------- Word (.docx) and Copy ---------------- */
  /* the blocks of the shown document for TallyReportDocx; figures as PNG (600 dpi) with the SVG beside it */
  async function wordBlocks(d, tab, project) {
    const out = [];
    const pic = async (r, caption) => {
      if (!r || !r.ok) return;
      const png = await root.TallyReport.raster(r.svg, r.page.w, r.page.h, 600);
      out.push({ kind: 'figure', png, svg: r.svg, wMm: r.page.w, hMm: r.page.h, descr: project.name, caption });
    };
    const sec = s => { out.push({ kind: 'heading', text: s.heading }); for (const x of s.paragraphs || []) out.push({ kind: 'para', runs: x }); if (s.rows && s.rows.length) out.push({ kind: 'rows', rows: s.rows }); };
    if (tab === 'si') {
      const S = d.si, by = id => S.sections.find(x => x.id === id), f = figureS1(d, INNER);
      out.push({ kind: 'title', text: project.name }, { kind: 'subtitle', text: S.subtitle });
      for (const l of sayLines(d)) out.push({ kind: 'para', runs: [l] });
      for (const id of ['how', 'checks', 'robust', 'effect']) if (by(id)) sec(by(id));
      if (f) await pic(f.r, f.lines);
      if (by('data')) sec(by('data'));
      if (S.table) out.push({ kind: 'table', title: S.table.title, columns: S.table.columns, rows: S.table.rows });
      if (by('software')) sec(by('software'));
      return out;
    }
    const R = d.report, results = resultsOf(R), hide = results.screenOnly || [], L = laid(d, INNER);
    out.push({ kind: 'title', text: R.title });
    if (R.author) out.push({ kind: 'para', runs: [R.author] });
    for (const l of sayLines(d)) out.push({ kind: 'para', runs: [l] });
    beforeResults(R).forEach(s => sec(s));
    out.push({ kind: 'heading', text: results.heading });
    L.paragraphs.forEach((x, i) => { if (!hide.includes(i)) out.push({ kind: 'para', runs: x }); });   /* the Results text directly under Methods, then the tables (5 Dec 2026) */
    for (const t of L.tables) out.push({ kind: 'table', title: [{ text: t.label, bold: true }].concat(t.t.title ? [' ' + t.t.title] : []), columns: t.t.columns, rows: t.t.rows, groups: t.t.groups, over: t.t.over, fit: true });
    for (const f of L.figs) await pic(f.r, [[{ text: f.label, bold: true }, ' ', ...[].concat(f.caption)]]);
    afterResults(R).forEach(s => sec(s));
    return out;
  }
  /* an SVG on its own (a picture) is read only with its namespace: the counts family's Figure 1 (families/counts.js) has
     none, so its Word file failed ("could not be drawn as a picture"; walk P10). The one rule: report-docx.js withNs */
  const withNs = svg => (root.TallyReportDocx || require('./report-docx.js')).withNs(svg);
  /* a figure's SVG (our own figure code's output) as PNG bytes at dpi, on a white ground, through the page's canvas */
  function raster(svg, wMm, hMm, dpi) {
    svg = withNs(svg);
    const w = Math.round(wMm / 25.4 * dpi), h = Math.round(hMm / 25.4 * dpi);
    return new Promise((ok, no) => {
      const img = new Image(w, h);
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d'); if (!g) return no(new Error(tr('The figure could not be drawn as a picture.')));
        g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
        c.toBlob(b => (b ? b.arrayBuffer().then(a => ok(new Uint8Array(a)), no) : no(new Error(tr('The figure could not be drawn as a picture.')))), 'image/png');
      };
      img.onerror = () => no(new Error(tr('The figure could not be drawn as a picture.')));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  const fileName = (project, tab) => `${String(project.name || 'Tally').replace(/[\\/:*?"<>|\u0000-\u001f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, 80) || 'Tally'} - ${tab === 'si' ? tr('Supplementary information') : tr('Report')}.docx`;
  async function word(ctx, again) {
    const tab = state.tab;   /* fixed before any wait: a tab switched while the file is made never changes which one is saved (B5) */
    if (tab === 'arrive') return;
    try {
      const d = await docs(ctx.project);
      if (d.reason) return ctx.A.say(d.reason, 'error');
      const blocks = await wordBlocks(d, tab, ctx.project);
      const bytes = root.TallyReportDocx.build(blocks, { title: ctx.project.name });
      await ctx.A.saveFile(fileName(ctx.project, tab), bytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    } catch (x) { ctx.A.say(tr('Could not make the Word file: {m}', { m: (x && x.message) || String(x) }), 'error'); }
  }
  /* Copy: rich HTML (headings, formatted runs, tables, AND embedded 200-DPI PNG figures for LibreOffice Writer & Word) plus plain text */
  const escHtml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function runsHtml(x) {
    if (x == null) return '';
    if (typeof x === 'string') return escHtml(x);
    if (Array.isArray(x)) return x.map(runsHtml).join('');
    let out = escHtml(x.text != null ? x.text : x.italic != null ? x.italic : '');
    if (x.bold) out = '<b>' + out + '</b>';
    if (x.italic === true || (x.italic != null && x.text == null)) out = '<i>' + out + '</i>';
    if (x.underline) out = '<u>' + out + '</u>';
    if (x.strike) out = '<s>' + out + '</s>';
    if (x.sup) out = '<sup>' + out + '</sup>';
    if (x.sub) out = '<sub>' + out + '</sub>';
    return out;
  }
  function svgToPngDataUrl(svg, dpi = 200) {
    return new Promise(resolve => {
      try {
        const vb = /viewBox="[\d.\s-]+"/.exec(svg);
        const wm = /width="([\d.]+)(mm|px)?"/.exec(svg), hm = /height="([\d.]+)(mm|px)?"/.exec(svg);
        let w = wm ? parseFloat(wm[1]) * (wm[2] === 'mm' ? 96 / 25.4 : 1) : 560;
        let h = hm ? parseFloat(hm[1]) * (hm[2] === 'mm' ? 96 / 25.4 : 1) : 380;
        if ((!wm || !hm) && vb) { const p = vb[0].replace(/[^0-9.\s-]/g, '').trim().split(/\s+/).map(Number); if (p[2] > 0 && p[3] > 0) { w = p[2] * (96 / 25.4); h = p[3] * (96 / 25.4); } }
        const k = dpi / 96, img = new Image();
        img.onload = () => {
          const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
          const g = cv.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height); g.scale(k, k); g.drawImage(img, 0, 0, w, h);
          resolve({ url: cv.toDataURL('image/png'), w: Math.round(w), h: Math.round(h) });
        };
        img.onerror = () => resolve(null);
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      } catch { resolve(null); }
    });
  }
  const keepShown = (xs, hide) => xs.filter((x, i) => !(hide || []).includes(i));   /* paragraphs for the screen only are never copied */
  async function copyHtml(d, tab) {
    const doc = tab === 'si' ? d.si : d.report, said = sayLines(d), L = tab === 'si' ? null : laid(d);
    const figImgs = new Map();
    if (L) for (const f of L.figs) if (f.r && f.r.ok && f.r.svg) { const png = await svgToPngDataUrl(f.r.svg); if (png) figImgs.set(f.id, png); }
    const tblHtml = (tb, label) => {
      const cap = label ? '<p style="margin:10px 0 4px;"><b>' + escHtml(label) + '</b>' + (tb.title ? ' ' + escHtml(tb.title) : '') + '</p>' : '';
      const ths = tb.columns.map(c => '<th style="border-bottom:1.5px solid #333;padding:4px 8px;text-align:left;">' + runsHtml(c) + '</th>').join('');
      const trs = tb.rows.map((r, k) => (tb.groups && tb.groups.includes(k)
        ? '<tr><td colspan="' + tb.columns.length + '" style="padding:6px 8px;font-weight:bold;">' + runsHtml(r[0]) + '</td></tr>'
        : '<tr>' + r.map(v => '<td style="border-bottom:1px solid #ddd;padding:4px 8px;">' + runsHtml(v) + '</td>').join('') + '</tr>')).join('');
      return cap + '<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:10pt;margin:6px 0 12px;"><thead><tr>' + ths + '</tr></thead><tbody>' + trs + '</tbody></table>';
    };
    const parts = ['<div style="font-family:Arial,sans-serif;font-size:11pt;color:#111;line-height:1.45;">'];
    parts.push('<h1 style="font-size:14pt;margin:0 0 6px;">' + runsHtml(doc.title) + '</h1>');
    if (doc.subtitle) parts.push('<p style="margin:0 0 6px;">' + runsHtml(doc.subtitle) + '</p>');
    if (doc.author) parts.push('<p style="margin:0 0 8px;color:#555;">' + runsHtml(doc.author) + '</p>');
    for (const s of said) parts.push('<p style="margin:4px 0;">' + escHtml(s) + '</p>');
    for (const s of doc.sections) {
      parts.push('<h2 style="font-size:12pt;margin:14px 0 6px;">' + runsHtml(s.heading) + '</h2>');
      const numbered = L && s.id === 'results';
      for (const x of keepShown(numbered ? L.paragraphs : s.paragraphs || [], numbered ? resultsOf(doc).screenOnly : s.screenOnly)) parts.push('<p style="margin:0 0 8px;">' + runsHtml(x) + '</p>');
      for (const r of s.rows || []) parts.push('<p style="margin:3px 0;"><b>' + runsHtml(r.label) + ':</b> ' + runsHtml(r.value) + '</p>');
      if (numbered) for (const x of L.tables) parts.push(tblHtml(x.t, x.label));
      else for (const tb of s.tables || []) parts.push(tblHtml(tb));
      if (numbered) for (const f of L.figs) {
        const png = figImgs.get(f.id);
        if (png) parts.push('<p style="margin:12px 0 4px;"><img src="' + png.url + '" width="' + png.w + '" height="' + png.h + '" alt="' + escHtml(f.label) + '" style="max-width:100%;height:auto;"></p>');
        parts.push('<p style="margin:0 0 12px;font-size:10pt;"><b>' + escHtml(f.label) + '</b> ' + runsHtml(f.caption) + '</p>');
      }
    }
    if (doc.table) parts.push('<p style="font-weight:bold;margin:12px 0 4px;">' + runsHtml(doc.table.title) + '</p>' + tblHtml(doc.table));
    parts.push('</div>');
    return parts.join('');
  }
  async function copy(ctx) {
    const tab = state.tab;   /* fixed before any wait (B5) */
    if (tab === 'arrive') return;
    try {
      const d = await docs(ctx.project);
      if (d.reason) return ctx.A.say(d.reason, 'error');
      const plain = copyText(d, tab);
      if (typeof root.ClipboardItem === 'function' && navigator.clipboard && navigator.clipboard.write) {
        try {
          const html = await copyHtml(d, tab);
          await navigator.clipboard.write([new root.ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([plain], { type: 'text/plain' }),
          })]);
          ctx.A.say(tr('Copied with figures and tables. Paste straight into Word or LibreOffice Writer.'));
          return;
        } catch { /* fallback to plain text below */ }
      }
      ctx.A.copy(plain);
    } catch (x) { ctx.A.say(tr('Could not copy: {m}', { m: (x && x.message) || String(x) }), 'error'); }
  }
  /* Copy: the report with the same numbers, citation and figure order as the screen, Print and Word (laid; review, 5 Dec) */
  const copyText = (d, tab) => (tab === 'si' ? plainText(d.si, sayLines(d)) : plainText(d.report, sayLines(d), laid(d)));
  function plainText(doc, said, L) {
    const W = root.TallyReportWriter, t = x => W.text(x), lines = [t(doc.title)];
    if (doc.subtitle) lines.push(t(doc.subtitle));
    if (doc.author) lines.push(t(doc.author));
    if (said && said.length) lines.push('', ...said);
    /* a wrapped header on one line: "Silk productivity (%), mean (95% CI)", "Difference (95% CI)", "Welch's t-test, pair of diets" */
    const oneLine = h => t(h).replace(/(,?)\n(\(?)/g, (m, comma, paren) => (paren ? ' (' : ', '));
    const overLine = tb => (Array.isArray(tb.over) && tb.over.length ? [tb.columns.map((c, i) => { const o = tb.over.find(q => q[1] === i); return o ? oneLine(o[0]) : ''; }).join('\t')] : []);
    const tab = tb => [...overLine(tb), tb.columns.map(oneLine).join('\t'), ...tb.rows.map((r, k) => (tb.groups && tb.groups.includes(k) ? t(r[0]) : r.map(t).join('\t')))].join('\n');
    for (const s of doc.sections) {
      lines.push('', t(s.heading));
      const numbered = L && s.id === 'results';
      for (const x of keepShown(numbered ? L.paragraphs : s.paragraphs || [], numbered ? resultsOf(doc).screenOnly : s.screenOnly)) lines.push(t(x));
      for (const r of s.rows || []) lines.push(t(r.label) + ': ' + t(r.value));
      if (numbered) for (const x of L.tables) lines.push(x.label + (x.t.title ? ' ' + x.t.title : ''), tab(x.t));
      else for (const tb of s.tables || []) lines.push(tab(tb));
      if (numbered) for (const f of L.figs) lines.push('', f.label + ' ' + t(f.caption));
      else if (s.id === 'results' && doc.figure && doc.figure.caption) lines.push('', t(doc.figure.label) + ' ' + t(doc.figure.caption));
    }
    if (doc.table) lines.push('', t(doc.table.title), tab(doc.table));
    return lines.join('\n');
  }

  /* ---------------- the inputs of the text engine, from the project and its datasheet ----------------
     Words only: the numbers are the engine's (compute). What the inputs do not hold is left out, so the writer says
     "not known". The trial study's words are EXAMPLE.md's (shared-example-silkworm-2026-11-22), kept by its id. */
  const EXAMPLE_WORDS = {
    silkdiets: { species: 'silkworm', latin: 'Bombyx mori', unit: { one: 'larva', many: 'larvae' }, housing: 'alone', kept: 'reared',
      factor: { one: 'diet', many: 'diets', on: 'on', arrive: 'fed' }, noControl: true, measures: ['Silk productivity', 'Cocoon weight'] },
  };
  /* the organism as the report names it; the questions' field pack name is a plural ("Silkworms"), so it is made singular before the unit ("16 silkworm larvae") */
  const orgOf = a => (o => (o === 'silkworms' ? 'silkworm' : o))(String(a.org || '').trim().toLowerCase());
  const LATIN = { silkworm: 'Bombyx mori', mouse: 'Mus musculus', rat: 'Rattus norvegicus', zebrafish: 'Danio rerio', 'fruit fly': 'Drosophila melanogaster' };
  /* the Latin name the report writes: the one typed in the title row's Species box when it is a Latin name (polish, 5 Dec 2026), else the field's own */
  const speciesOf = () => root.TallySpecies || (typeof require === 'function' ? (() => { try { return require('./species.js'); } catch { return null; } })() : null);
  function latinOf(t, X, ex, org) {
    let typed = '';
    if (t && Array.isArray(t.cols) && X && X.labelValue) for (let j = 0; j < t.cols.length && !typed; j++) typed = String(X.labelValue(t, j, 'species') || '').trim();
    const S = speciesOf();
    return typed && S && S.isLatin(typed) ? typed : ex ? ex.latin : LATIN[org];
  }
  const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
  /* the analysis ledger (handover.js ledgerOf): one account of each outcome, read here and never recounted.
     items: [{ key, name, run }], the first the primary outcome. Gives null when no run carries a ledger. */
  function ledgerAccount(items, marksOnly) {
    const have = items.filter(x => x && x.run && x.run.ledger && typeof x.run.ledger === 'object');
    if (!have.length || have.length !== items.length || have.some(x => x.run.ledger.error || !Number.isInteger(x.run.ledger.entered))) return null;   /* a ledger that could not be made: the old counts, never undefined (code review 16 Dec 2026) */
    const ledgers = {}, warn = [];
    for (const x of have) {
      ledgers[x.key] = x.run.ledger;
      if (x.run.ledger.consistent === false) warn.push({ measure: x.name, engineN: x.run.ledger.engineN, analysed: x.run.ledger.analysed, disagree: Array.isArray(x.run.ledger.disagree) ? x.run.ledger.disagree.slice() : [] });
    }
    const plain = { excluded: tr('left out'), unassigned: tr('no group, ID or holder recorded'), incomplete: tr('a reading was missing'), blank: tr('a value was missing') };
    const byId = new Map();
    /* a unit left out only because a value is blank or its group, id or holder is missing is counted by the families' own missing-value words (the ledger keeps it in data.ledgers); the list names marks and incomplete units (marksOnly, for the correlation, regression and one-column paths: marks only, as before) */
    for (const x of have) for (const u of (x.run.ledger.omittedUnits || []).filter(q => (marksOnly ? q.reason === 'excluded' : q.reason === 'excluded' || q.reason === 'incomplete'))) {
      const k = String(u.id) + '\u0001' + String(u.group || '');
      if (!byId.has(k)) byId.set(k, []);
      byId.get(k).push({ name: x.name, u, measure: x.run.ledger.measure || [] });
    }
    const leftOut = [];
    for (const list of byId.values()) {
      const every = have.every(x => (x.run.ledger.omittedUnits || []).some(q => String(q.id) === String(list[0].u.id) && String(q.group || '') === String(list[0].u.group || ''))), first = list[0].u;
      const text = u => (typeof u.text === 'string' && u.text.trim() ? u.text.trim() : u.code === 'fewer_than_2_times' ? tr('fewer than 2 distinct times') : plain[u.reason] || tr('left out'));
      const whole = e => e.u.code === 'fewer_than_2_times' || (e.u.reason === 'excluded' || e.u.reason === 'unassigned') && (every || (e.u.on || []).some(c => !e.measure.includes(c)));
      if (every && list.every(e => e.u.reason === first.reason)) {
        leftOut.push({ id: String(first.id), group: first.group || '', entirely: whole(list[0]), from: have.length === 1 ? list[0].name : '', reason: text(first), why: first.reason });
      } else for (const e of list) leftOut.push({ id: String(e.u.id), group: e.u.group || '', entirely: whole(e), from: e.name, reason: text(e.u), why: e.u.reason });
    }
    return { ledgers, entered: have[0].run.ledger.entered, leftOut, warnings: warn };
  }
  /* the rows a run left out by a mark (handover.js run.left: left_out or died), with the mark's own text taken from any column of the row */
  function marksOfRun(run, t, X) {
    const mp = new Map(), STRUCT = ['blank', 'incomplete', 'no_group', 'no_id', 'no_holder', 'no_date'];
    for (const x of run && Array.isArray(run.left) ? run.left : []) for (const r of (x && x.rows) || []) {
      let k = null;
      for (let j = 0; j < t.cols.length && !k; j++) { const q = X.mark(t, r, j); if (q && (q.kind === 'out' || q.kind === 'died')) k = q; }
      if (x.why === 'left_out' || x.why === 'died') mp.set(r, k || { kind: x.why === 'died' ? 'died' : 'out', text: '' });
      else if (k && !STRUCT.includes(x.why) && !mp.has(r)) mp.set(r, k);
    }
    return mp;
  }
  /* put the ledger's account on a data record (a path that read the sheet through one hand-over run) */
  function withLedger(data, acct) {
    if (!acct) return data;
    data.entered = acct.entered; data.leftOut = acct.leftOut; data.ledgers = acct.ledgers;
    if (acct.warnings.length) data.ledgerWarnings = acct.warnings;
    return data;
  }
  const cap = w => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w);
  const lower = w => (w && !/^.[A-Z]/.test(w) ? w.charAt(0).toLowerCase() + w.slice(1) : w);
  const unitShort = u => { const m = /\(([^)]+)\)/.exec(u || ''); return m ? m[1] : (u || ''); };
  const unitWord = u => String(u || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const MASS = /^(g|mg|kg|µg|ug)$/;

  /* a value the hand-over left out because its row has no animal code, no group or no cage: which rows, in words (the
     adapter's, the Result page's own); null when there is none */
  const leftReason = b => SAY().leftWords(b, tr);

  const nestGapWords = one => tr('The report on {many} is not written yet when a value inside a {one} is left out or missing. The Result page shows the analysis.', { one, many: root.TallySheet && root.TallySheet.plural ? root.TallySheet.plural(one) : one + 's' });
  const sharedWords = () => tr('The report is not written yet for data in which several share a container: it would count each one, not each container. The Result page shows the analysis.');
  /* t: the datasheet (cols, rows, meta), p: the project. -> { plan, data, runs: [{ key, run }] } (run: what TallyHandover.build gave) */
  function inputs(t, p, X) {
    const story = x => (root.TallyPlan && typeof root.TallyPlan.story === 'function' ? root.TallyPlan.story(x) : { background: '', aims: '' });   /* the plan's own reader (plan.js story): one source */
    const a = (p.plan && p.plan.answers) || {}, ex = own(EXAMPLE_WORDS, p.example) ? EXAMPLE_WORDS[p.example] : null;
    if (!t || !t.meta) return { reason: tr('The datasheet has no column details.') };
    const m = t.meta.cols, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim();
    const planGroups = Array.isArray(a.groups) ? a.groups : [];
    /* which columns are read, and the engine's input, are the hand-over's (handover.js), the same as the result page */
    const H = root.TallyHandover || (typeof require === 'function' ? require('./handover.js') : null);
    const sheet = { cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(t.meta) };   /* the right panel's labels once it has labelled the sheet, else the sheet's old record */
    /* two factors: the second one's column as the user labelled it, never by its name (as result.js gather does; handover.js withSecond) */
    const ch0 = a.flow && a.flow.choice;
    /* tests from summary statistics (job stats-g2-s2): the numbers typed on the plan's choice, not the datasheet (families/summary.js) */
    { const shS = p.result && p.result.ok && p.result.primary ? p.result.primary.test : null, anS = a.flow && root.TallyPlan && root.TallyPlan.analysis ? root.TallyPlan.analysis(a) : null;
      if (shS === 'fromsummary' || (!shS && anS && anS.id === 'fromsummary')) return summaryInputs(p, a, ex, sheet, shS, anS); }
    /* the E-value (job stats-g9-s1; families/causalmodels.js): the numbers typed, no datasheet column read */
    { const shE = p.result && p.result.ok && p.result.primary ? p.result.primary.test : null, anE = a.flow && root.TallyPlan && root.TallyPlan.analysis ? root.TallyPlan.analysis(a) : null;
      if (shE === 'e_value' || (!shE && anE && anE.id === 'e_value')) return evalueInputs(p, a, ex, sheet, shE, anE); }
    /* colony counts, most probable number, cell counts and the calibration line (job stats-g11-s1; families/labcounts.js): the rows the hand-over read, named columns or typed */
    { const shL = p.result && p.result.ok && p.result.primary ? p.result.primary.test : null, anL = a.flow && root.TallyPlan && root.TallyPlan.analysis ? root.TallyPlan.analysis(a) : null, tL = shL || (anL && anL.id);
      if (['cfu_count', 'mpn', 'cell_counts', 'od_calibration', 'plate_quality', 'b_score', 'qpcr_efficiency', 'qpcr_normalise', 'interaction_interval', 'conjoint_amce', 'mediation', 'mediation_parallel', 'mediation_serial', 'moderated_mediation', 'moderated_mediation_second', 'binding_saturation', 'binding_competitive', 'binding_association', 'binding_dissociation', 'schild', 'operational_model', 'dose_biphasic', 'dose_bell', 'inhibition', 'logisticgrowth', 'curve-form', 'user_equation_fit', 'linearplateau', 'quadraticplateau', 'von_bertalanffy', 'doseresponse', 'ic50-rules', 'ic50-relative', 'ic50-absolute', 'ic50-across-runs', 'curve-parameter-test', 'curve_residual_tests', 'curve_robust', 'curve_poisson', 'plate_normalise', 'standard_curve_interpolation', 'curve_area', 'curve_smooth', 'curve_derivative', 'benchmark_dose', 'parallelline', 'sloperatio', 'drug_synergy'].includes(tL)) return labInputs(p, a, ex, sheet, shL, anL, tL); }   /* the last four: job stats-g11-s2, families/assays.js */
    if (ch0 && ch0.factors === 'two' && H.withSecond) sheet.labels = H.withSecond(sheet.labels, t.meta);
    const w = H.find({ cols: sheet.cols, labels: sheet.labels, options: { order: planGroups } });
    /* a robust parameter design or an optimal design: only the columns picked are read, with or without a measurement column (job stats-g3-s3) */
    { const shF = p.result && p.result.ok && p.result.primary ? p.result.primary.test : null, anF = a.flow && root.TallyPlan && root.TallyPlan.analysis ? root.TallyPlan.analysis(a) : null, tF = shF || (anF && anF.id);
      const qState0 = root.TallyQuick && root.TallyQuick.state ? root.TallyQuick.state() : null;
      if (!shF && !anF && (p.mode === 'quick' || (qState0 && qState0.test))) return { reason: tr('No statistical test has run yet. Run a test from Identify my data or Choose test before opening the Report.') };
      if (tF === 'mixture_design' || tF === 'extreme_vertices_design') return typedDesignInputs(p, a, ex, sheet, shF, anF, tF);   /* typed numbers, no column read (job stats-g3-s4; families/mixture.js) */
      if (tF === 'robust_parameter_design' || tF === 'd_optimal_design' || tF === 'alpha_design' || tF === 'augmented_design' || tF === 'mixture_process_design' || tF === 'dynamic_taguchi') return runInputs(t, p, X, sheet, w, a, ex, tF, shF, anF, true);
      const F0 = root.TallyResultFamilies || (typeof require === 'function' ? require('./families/registry.js') : null);
      if (w.ok && w.group < 0 && tF && F0 && F0.test(tF) && F0.test(tF).input.kind === 'variables') {
        const Wr0 = root.TallyReportWriter || (typeof require === 'function' ? require('./report-writer.js') : null);
        if (Wr0 && Wr0.worded && !Wr0.worded(tF)) return { reason: tr('The report has no wording yet for this test ({test}), so it is not written. The Result page shows the result.', { test: shownName(F0, tF) }) };
        if (F0.of(tF).listOnly) return runInputs(t, p, X, sheet, w, a, ex, tF, shF, anF);
        return pairInputs(t, p, X, sheet, w, a, ex, tF, shF, anF);
      } }
    /* one column per condition, one row a unit (Before, After; Day 1, Day 2, Day 3): read as the Result page reads it
       (result.js gatherWide), the hand-over's own wide reading, never turned into rows here (job walk-fix-b, 29 Nov 2026) */
    /* apart: one column for each group, the units of one column not those of the next (result.js gatherWide, not paired; fix round, 3 Dec 2026):
       every filled cell is a unit, so the cells are counted, never the rows, and no id column is read (the hand-over reads none) */
    const apart = !!(w.ok && w.wide && sheet.labels.sheet.paired !== true && (w.measures || []).length >= 2);
    const wide = apart || !!(w.ok && w.wide && sheet.labels.sheet.paired === true && (w.measures || []).length >= 2);
    /* a test whose data are not groups in rows (a correlation) and that the report has no words for: said so, not "mark a group column" */
    if (w.ok && w.group < 0 && !wide) {
      const sh = p.result && p.result.ok && p.result.primary && typeof p.result.primary.test === 'string' ? p.result.primary.test : null, an1 = a.flow && root.TallyPlan && root.TallyPlan.analysis ? root.TallyPlan.analysis(a) : null;
      const F1 = root.TallyResultFamilies || (typeof require === 'function' ? require('./families/registry.js') : null), Wr1 = root.TallyReportWriter || (typeof require === 'function' ? require('./report-writer.js') : null), t1 = sh || (an1 && an1.id);
      if (t1 && F1 && F1.test(t1) && F1.test(t1).input.kind !== 'groups' && Wr1 && Wr1.worded && !Wr1.worded(t1)) return { reason: tr('The report has no wording yet for this test ({test}), so it is not written. The Result page shows the result.', { test: shownName(F1, t1) }) };
      /* two measurements of each unit (a correlation), with words: read as the Result page reads them (families/correlation.js gather) */
      /* a designed experiment (families/doe.js, listOnly): one measurement, the factors its own columns, read as the Result page reads them (job stats-g3-s2) */
      if (t1 && F1 && F1.test(t1) && F1.test(t1).input.kind === 'variables' && F1.of(t1).listOnly) return runInputs(t, p, X, sheet, w, a, ex, t1, sh, an1);
      if (t1 && F1 && F1.test(t1) && F1.test(t1).input.kind === 'variables') return pairInputs(t, p, X, sheet, w, a, ex, t1, sh, an1);
      /* one column against a reference value, with words: read as the Result page reads it (families/onesample.js gather) */
      if (t1 && F1 && F1.test(t1) && F1.test(t1).input.kind === 'one') return oneInputs(t, p, X, sheet, a, ex, t1, sh, an1);
    }
    if (!w.ok || (w.group < 0 && !wide)) return { reason: tr('Mark a group column and a measurement column in the datasheet.') };
    const idc = apart ? -1 : w.id, g = w.group, cols = wide ? [w.measures[0]] : w.measures, js = wide ? w.measures : [];
    /* the same measurement on several dates belongs to the same ones measured: no report of each date apart */
    if (!wide && cols.length > 1 && sheet.labels.sheet.differs === 'when') return { reason: tr('The datasheet holds the same measurement on {n} dates. The report would treat each date apart, so it is not written yet. Use "Choose test" beside the datasheet.', { n: cols.length }) };
    const rows = [];
    for (let r = 0; r < t.rows; r++) if (wide ? js.some(j => cell(j, r)) || (idc >= 0 && cell(idc, r)) : cell(g, r) || (idc >= 0 && cell(idc, r))) rows.push(r);
    /* the groups: each row's group, or (wide) the columns' names, as the Result page names them */
    const seen = wide ? js.map(j => String(t.cols[j].name).trim()) : [...new Set(rows.map(r => cell(g, r)).filter(Boolean))];
    const order = wide ? (planGroups.length === seen.length && planGroups.every(n => seen.includes(n)) ? planGroups.slice() : seen)
      : planGroups.length && planGroups.every(n => seen.includes(n)) && seen.every(n => planGroups.includes(n)) ? planGroups.slice() : seen;
    const short = j => t.cols[j].name.replace(/\s*\([^)]*\)\s*$/, '');
    /* the name every page shows (names.js): the title row's, or the example's own words while its title is not retyped */
    const NM = root.TallyNames || (typeof require === 'function' ? require('./names.js') : null);
    const nameOf = j => (NM && NM.nameOf(t, j)) || (m[j].holds === 'Measurement' && m[j].what ? cap(m[j].what) : short(j));
    const decOf = j => (m[j].calc ? Math.max(decimalsOf(X, t, m[j].calc.a), decimalsOf(X, t, m[j].calc.b)) : decimalsOf(X, t, j));
    const measureOf = j => {
      const c = m[j], x = { key: 'm' + j, col: j, name: nameOf(j), unit: unitShort(c.unit) || (NM ? NM.unitOf(t, j) : ''), decimals: decOf(j) };
      if (unitWord(c.unit) && unitWord(c.unit) !== x.unit) x.unitWord = unitWord(c.unit);
      if (c.calc && c.calc.op === 'ratio100') {
        const A = lower(nameOf(c.calc.a)), B = lower(nameOf(c.calc.b));
        x.calc = tr('{a} divided by {b}, times 100', { a: A, b: B });
        x.formula = tr('{a} / {b} × 100', { a: A, b: B });
        x.define = tr('{a} as a percentage of {b}', { a: A, b: B });
      }
      return x;
    };
    let chosen = cols.map(measureOf);
    /* wide: one measure, held in every condition's column, named by the plan or its details (result.js gatherWide) */
    if (wide) chosen = [Object.assign(chosen[0], { name: String(a.measure || '').trim() || (m[js[0]].what ? cap(m[js[0]].what) : tr('Measurement')) })];
    const want = String(a.measure || '').trim().toLowerCase(), prim = chosen.find(x => x.name.toLowerCase() === want || short(x.col).toLowerCase() === want);
    if (ex) chosen = ex.measures.map(n => chosen.find(x => x.name === n)).filter(Boolean);
    else if (prim) chosen = [prim];
    if (prim && chosen.includes(prim)) chosen = [prim, ...chosen.filter(x => x !== prim)];
    /* several results: the report's own runs are of the main result, on the measure the Result page ran it on; the others come from the
       Result page's record of each by its own test (several.js; job dead-paths, 6 Dec 2026) */
    const fc0 = a.flow && a.flow.choice;
    if (fc0 && fc0.family && p.result && p.result.data) { const mc = chosen.find(x => String(t.cols[x.col].name).trim() === String(p.result.data.measureCol || '').trim()); if (mc) chosen = [mc]; }
    if (!chosen.length) return { reason: tr('Mark a group column and a measurement column in the datasheet.') };
    const marksBy = new Map();   /* per measure: the rows its run left out by a mark, read from the run (the ledger's own record), never recounted from the columns */
    const marksFor = col => { const x = runs.find(q => q.key === 'm' + col) || runs[0]; if (!marksBy.has(x)) marksBy.set(x, marksOfRun(x.run, t, X)); return marksBy.get(x); };
    /* Q191 option A: each cage's larvae, planned (its rows) and analysed (a value, not left out), with the reason of each one missing; null when none is */
    const nestGaps = (rs, col, hcIn, insideIn) => {
      const hc = hcIn != null ? hcIn : w.holder, blanks = new Map(((sheet.labels.cols[col] || {}).blanks || []).map(x => [x.row, x])), cages = new Map();
      for (const r of rs) {
        const h = cell(hc, r); if (!h) continue;
        if (!cages.has(h)) cages.set(h, { name: /^\d+$/.test(h) ? cap(lower(short(hc))) + ' ' + h : h, group: cell(g, r), planned: 0, analysed: 0, why: [] });
        const c = cages.get(h), k = marksFor(col).get(r) || null, v = cell(col, r);
        c.planned++;
        if (!k && v) { c.analysed++; continue; }
        const b = blanks.get(r), text = k ? (k.text || (k.kind === 'died' ? tr('died') : tr('left out'))) : b && b.text ? b.text : b && b.why ? R0why(b.why) : tr('no value');
        c.why.push(tr('{id}: {why}', { id: idc >= 0 && idc !== hc && cell(idc, r) ? cell(idc, r) : tr('row {n}', { n: r + 1 }), why: String(text).slice(0, 80) }));
      }
      const all = [...cages.values()];
      if (!all.some(c => c.analysed < c.planned)) return null;
      const inside = insideIn || (subjOf(a) || (idc >= 0 ? { one: lower(short(idc)), many: X.plural(lower(short(idc))) } : { one: tr('row'), many: tr('rows') })), hOne = lower(short(hc)), hMany = X.plural(hOne);
      const groups = order.map(n => { const cs = all.filter(c => c.group === n); return { name: n, planned: cs.reduce((x, c) => x + c.planned, 0), analysed: cs.reduce((x, c) => x + c.analysed, 0), cages: cs.filter(c => c.analysed > 0).length }; });
      const few = groups.find(q => q.cages < 2);
      if (few) return { reason: tr('The report on {one} means needs at least 2 {many} with a value in each group; {g} has {n}. The Result page shows the analysis.', { one: hOne, many: hMany, g: few.name, n: few.cages }) };
      const kept = all.filter(c => c.analysed > 0), max = Math.max(...kept.map(c => c.analysed)), min = Math.min(...kept.map(c => c.analysed));
      const share = groups.map(q => (q.planned ? 1 - q.analysed / q.planned : 0)), spread = Math.max(...share) - Math.min(...share);
      return { cages: all.filter(c => c.analysed < c.planned), groups, dropped: all.filter(c => c.analysed === 0).map(c => ({ name: c.name, group: c.group })),
        small: kept.filter(c => c.analysed === 1 || c.analysed < max / 2).map(c => ({ name: c.name, group: c.group, analysed: c.analysed })),
        n: kept.length, entered: all.length, planned: all.reduce((x, c) => x + c.planned, 0), analysed: all.reduce((x, c) => x + c.analysed, 0),
        warn: { missing: spread >= 0.2 - 1e-12 ? groups.map((q, i) => ({ name: q.name, pct: Math.round(share[i] * 100) })) : null, sizes: max > 3 * min ? [min, max] : null }, inside };
    };
    const R0why = why => { const F = root.TallyResultFamilies || (typeof require === 'function' ? require('./families/registry.js') : null); return F && F.reasonOf ? F.reasonOf(why, tr) : tr('the reason was not recorded'); };
    /* one run per measure, of exactly the test and options of the shown result (the last run of the Result page,
       result.js: p.result), built as the Result page builds it. Before this (job report-test, 29 Nov 2026) the page
       always ran the Welch family, so the report of a Kruskal-Wallis run printed Welch numbers. A plan changed to
       another test since the run has no shown result (the Result page asks for a new run), so no report is written.
       Before any run, the test is the plan's own (TallyPlan.analysis, the one the Result page will run), or, where
       the plan's test cannot be run, none; a study with no questions plan and no run keeps the Welch family by the
       number of groups, which is what its Result page runs. Never a test the plan did not choose. */
    const shown = p.result && p.result.ok && p.result.primary && typeof p.result.primary.test === 'string' ? p.result : null;
    const an = a.flow && root.TallyPlan && root.TallyPlan.analysis ? root.TallyPlan.analysis(a) : null;
    const notRun = tr('The planned test has not been run yet. Run it on the Result page: the report is written from that result.');
    const qState = root.TallyQuick && root.TallyQuick.state ? root.TallyQuick.state() : null;
    if (!shown && !an && (p.mode === 'quick' || (qState && qState.test))) {
      return { reason: tr('No statistical test has run yet. Run a test from Identify my data or Choose test before opening the Report.') };
    }
    /* a test picked from the list of tests (result.js: the result keeps tallysChoice) is reported as it was run, while Tally's choice is what it was then */
    const pk = pickedOf(p, an);
    /* a planned test that ran by a route (a share of yes per holder as the GEE logistic model; families/registry.js ranFor, job dead-paths-e2) is the plan's */
    const FamR0 = root.TallyResultFamilies || (typeof require === 'function' ? require('./families/registry.js') : null), ranFor = (x, a1) => x === a1.id || (!!a1.via && a1.via === x && !!FamR0 && FamR0.ranFor(x, a1.id, 'share'));   /* a route only when the plan runs by it (plan.js via) */
    if (shown && an && !ranFor(shown.primary.test, an) && !pk) return { reason: notRun };
    if (!shown && an && (!an.id || !an.canRun)) return { reason: notRun };
    /* each test's input comes from its family file (families/registry.js); a plan from before the question flow takes the old-plan test */
    const Fam = root.TallyResultFamilies || (typeof require === 'function' ? require('./families/registry.js') : null);
    const tid = shown ? shown.primary.test : an ? an.id : Fam ? Fam.oldPlan(order.length) : null, T = Fam ? Fam.test(tid) : null;
    const two = T && T.input.kind === 'groups' ? T.input.groups === 2 : T ? 'n/a' : null;   /* only a test of groups is held to the number of groups */
    const counts = !!(T && T.input.kind === 'table');   /* counts: the family's own report (reportDoc), the number of groups its own fits() says */
    const Wr = root.TallyReportWriter || (typeof require === 'function' ? require('./report-writer.js') : null);
    if (two === null || (Wr && Wr.worded && !Wr.worded(tid))) return { reason: tr('The report has no wording yet for this test ({test}), so it is not written. The Result page shows the result.', { test: shownName(Fam, tid) }) };
    if (counts ? Fam.of(tid).fits(tid, order.map(n => ({ name: n, values: [] }))) : two !== 'n/a' && two !== (order.length === 2)) return { reason: notRun };
    const control = shown ? (shown.planned && shown.planned.control ? String(shown.planned.control) : '') : an && an.control ? String(an.control) : '';
    if (control && !order.includes(control)) return { reason: notRun };
    const fc = a.flow && a.flow.choice;
    /* a route (the GEE logistic model for a share of yes per holder): the hand-over is given the plan's own choice, which it runs by the route, as the Result page does */
    const bid = fc && an && an.via && an.via === tid && fc.id === an.id ? an.id : tid;
    const runs = chosen.map(x => ({ key: x.key, run: H.build({ cols: sheet.cols, labels: sheet.labels, chosen: chosenFor(p, bid, fc, pk, { id: tid, factors: 'one' }, order.length),
      options: Object.assign({ order }, wide ? {} : { measure: t.cols[x.col].name }, control ? { control } : {}, ownOptions(p, tid)) }) }));
    /* a refusal of the hand-over, in the Result page's own words (engine-adapter.js stopWords): kept together and no
       column says which, a group with fewer than 2, units in different units, a name in two spellings, ... */
    for (const r of runs) if (!r.run.ok) return { reason: SAY().stopWords(r.run, tr) };
    /* one rate per unit (handover.js rateRun, job dead-paths-3a; report since job report-routes, 6 Dec 2026): the report is written on the
       rates, in the measure's unit per time unit (on the log scale, log units per time unit, read as a relative percentage change), counting
       the units, never the readings, as the Result page does (result.js rateData) */
    const rateOf = key => { const r = runs.find(x => x.key === key); return r && r.run.rate ? r.run.rate : null; }, rate = runs.length ? rateOf(runs[0].key) : null;
    const rateUnit = q => (q.log ? tr('log units per {t}', { t: q.time }) : q.unit ? tr('{u} per {t}', { u: q.unit, t: q.time }) : tr('per {t}', { t: q.time }));
    const rateM = x => { const q = rateOf(x.key); return q ? Object.assign({}, x, { name: tr('{m} rate', { m: x.name }), unit: rateUnit(q) }, Number.isInteger(q.decimals) ? { decimals: Math.max(q.decimals, Number.isInteger(x.decimals) ? x.decimals : 0) } : {}) : x; };   /* a log rate's places: handover.js rate.decimals, as the Result page */
    /* the report's text, tables and figures count rows: with several rows in one unit (a pot, a cage) it is not written,
       rather than written with the rows as n (job right-panel-fix, 27 Nov 2026); the Result page shows that analysis.
       A test within subjects (paired, repeated) reads each subject once per condition, so its rows are n times the
       conditions; there only the hand-over's averaging (unit.averaged) says several were read as one (walk P4).
       A family with its own report whose input is a record of readings (families/mixed.js: one on each occasion) says
       through perUnit how many values a unit gives (job mixed-route, 29 Nov 2026) */
    const famT = Fam && Fam.of(tid), per = famT && famT.reportDoc && famT.perUnit && runs[0] && runs[0].run.ok ? famT.perUnit(tid, runs[0].run.input) : 1;
    const dc = per > 1 && Number.isFinite(per) ? sheet.labels.cols.findIndex(c => c && c.role === 'date') : -1;   /* the column of the occasions, for Table S1 */
    const withinKind = id => !!(Fam && Fam.test(id) && ['paired', 'repeated'].includes(Fam.test(id).input.kind));
    const within = r => withinKind(r.run.id) && !r.run.unit.averaged && (Array.isArray(r.run.input) ? r.run.unit.n * r.run.input.length >= r.run.unit.rows
      : Number.isFinite(per) && per > 1 && r.run.unit.n * per >= r.run.unit.rows);
    /* several in one holder (larvae in cages, plants in pots), a test of groups between holders: the report is written on
       the holders' means, n = the number of holders, exactly as the Result page computed it (the hand-over's run, the
       engine's unit means, every holder weighted the same: scope Q88 (a)); decided 2 Dec 2026 by best practice, n follows
       the design (JOB-LOG decision line, scope Q191 (1)). Anything else with several rows in one unit stays refused. */
    const nestedRun = r => r.run.unit.level === 'holder' && r.run.unit.averaged === true && r.run.unit.n < r.run.unit.rows && per === 1
      && T && (T.input.kind === 'groups' || withinKind(r.run.id) || (famT && famT.holderMeans === true)) && !(famT && famT.reportDoc) && !wide && w.holder >= 0 && sheet.labels.sheet.together === true;
    const nested = runs.length > 0 && runs.every(nestedRun) && runs.every(r => r.run.unit.n === runs[0].run.unit.n);   /* the rows may differ by measure: a larva missing in one only (Q191 A, counted per measure) */
    /* repeated technical readings of the same biological ID (e.g. triplicate qPCR wells per sample ID): averaged to one value per ID */
    const repIdRun = r => r.run.unit.level === 'one' && r.run.unit.n < r.run.unit.rows && per === 1
      && T && (T.input.kind === 'groups' || (famT && famT.holderMeans === true)) && !(famT && famT.reportDoc) && !wide && w.id >= 0;
    const repId = !nested && runs.length > 0 && runs.every(repIdRun) && runs.every(r => r.run.unit.n === runs[0].run.unit.n);
    const anyNested = nested || repId;
    /* a test whose model takes the holder as its own cluster (families/survivalextra.js vialfrailty: each one's time, the holder in the model)
       analyses the rows themselves, never averaged, so its report counts them, with the holders said beside (job survival extras, 5 Dec 2026) */
    const ownCluster = r => !r.run.unit.averaged && !!(Fam && Fam.of(r.run.id) && Fam.of(r.run.id).ownCluster === true);
    if (!anyNested && runs.some(r => (r.run.unit.averaged || r.run.unit.n < r.run.unit.rows) && !within(r) && !ownCluster(r))) return { reason: sharedWords() };
    /* the report never counts a row the test did not use: such a row is named, and no report is written until it is put right */
    for (const r of runs) { const why = leftReason(r.run); if (why) return { reason: why }; }
    const ids = idc >= 0 ? rows.map(r => cell(idc, r)).filter(Boolean) : [];
    /* what was entered and left out: the hand-over's ledger of each outcome (handover.js ledgerOf), never recounted here */
    const acct = ledgerAccount(runs.map(r => ({ key: r.key, name: (chosen.find(x => x.key === r.key) || {}).name, run: r.run })));
    const leftOut = acct ? acct.leftOut : [];
    /* one rate per unit: each one left out for fewer than 2 distinct times is named, entirely (handover.js rateRun left) */
    if (rate && !acct) for (const q of rate.left || []) if (!leftOut.some(x => x.id === String(q.id))) leftOut.push({ id: q.id, group: wide || g < 0 ? '' : cell(g, q.row), entirely: true, from: chosen[0].name, reason: tr('fewer than 2 distinct times') });
    /* nested, a larva missing or left out inside a cage: Q191 option A (tally/QUESTIONS.md, 5 Dec 2026, two independent science checks).
       The report is on the cage means of the larvae present, n = cages; each cage's larvae planned and analysed, with the reason of each one
       missing; a cage with none is dropped and the new n said; a cage with 1, or fewer than half the largest cage's count, is named; refused
       when a group keeps fewer than 2 cages; a warning when the share missing differs by 20 points or more, or cage sizes more than 3 times */
    /* each measure apart: a larva may lack one measure and not another (review, 6 Dec 2026) */
    const nestCol = nested ? w.holder : repId ? w.id : -1;
    const repInside = repId ? { one: tr('reading'), many: tr('readings') } : null;
    const gapsBy = anyNested ? chosen.map(x => ({ name: x.name, g: nestGaps(rows, x.col, nestCol, repInside) })).filter(x => x.g) : [];
    const bad = gapsBy.find(x => x.g.reason); if (bad) return { reason: bad.g.reason };
    const gaps = gapsBy.length ? Object.assign({}, gapsBy[0].g, chosen.length > 1 ? { by: gapsBy.map(x => Object.assign({ measure: x.name }, x.g)) } : {}) : null;
    const measured = wide ? [] : cols.filter(j => m[j].holds === 'Measurement');
    const subj = subjOf(a);
    const org = orgOf(a);
    /* nested: the holder (or biological ID for technical replicates) is the unit the report counts; the ones inside it are said once, with how many */
    const rawH = anyNested ? lower(short(nestCol)).replace(/[\s_-]+id$/i, '').trim() : '';
    const hOne = nested ? ((a.holder && String(a.holder).trim().toLowerCase()) || rawH || lower(short(w.holder)))
      : repId ? ((subj && subj.one) || rawH || tr('sample')) : '';
    const inside = nested ? (subj || (ex && ex.unit) || (idc >= 0 ? { one: lower(short(idc)), many: X.plural(lower(short(idc))) } : { one: tr('row'), many: tr('rows') }))
      : repId ? repInside : null;
    const plan = {
      title: p.name,
      author: authorOf(p) || undefined,
      species: ex ? ex.species : org || undefined,
      latin: latinOf(t, X, ex, org),
      unit: anyNested ? { one: hOne, many: X.plural(hOne) } : ex ? ex.unit : subj || undefined,
      nested: anyNested ? Object.assign({ one: inside.one, many: inside.many, rows: withinKind(tid) && idc >= 0 ? new Set(rows.map(r => cell(idc, r)).filter(Boolean)).size : runs[0].run.unit.rows, holders: runs[0].run.unit.n }, withinKind(tid) ? { within: true } : {}, gaps ? { gaps } : {}) : undefined,
      housing: housingOf(a, ex, sheet),
      kept: ex ? ex.kept : undefined,
      factor: ex ? ex.factor : apart ? { one: tr('group'), many: tr('groups') } : wide ? { one: tr('condition'), many: tr('conditions') } : Object.assign({ one: lower(short(g)), many: X && X.plural ? X.plural(lower(short(g))) : lower(short(g)) + 's' }, unitShort(m[g].unit) ? { unit: unitShort(m[g].unit) } : {}),   /* unit: of a column of doses (families/fourpl.js) */
      noControl: ex ? ex.noControl : undefined,
      measures: chosen.map(({ col, ...x }) => rateM(x)),
      rate: rate ? { readings: rate.readings, units: rate.units, dropped: rate.dropped, time: rate.time, log: rate.log } : undefined,
      primary: prim ? prim.key : undefined,
      sizingSentence: sizingLine(p) || undefined,
      sealed: p.plan && p.plan.sealed ? { at: p.plan.sealed.at, fingerprint: p.plan.sealed.sha256, dataEntered: p.plan.sealed.record && p.plan.sealed.record.dataEntered != null ? p.plan.sealed.record.dataEntered : null, plannedN: p.plan.sealed.record && p.plan.sealed.record.answers ? plannedNOf(p.plan.sealed.record.answers) : undefined } : undefined,
      smallest: a.smallest && a.smallest !== '?' ? a.smallest : undefined,
      background: story(a).background || undefined, aims: story(a).aims || undefined,
    };
    /* the units entered: a row each, but in a sheet of rows read within subjects (paired, repeated) a subject has a row
       per condition, so the subjects are counted (review round 3, walk-fix-b) */
    /* a column that says whether the event happened (a survival test) is part of the data: it follows the time in Table S1 */
    const evs = wide ? [] : (sheet.labels.cols || []).map((c, j) => (c && c.role === 'event' && j !== idc && j !== g && !cols.includes(j) ? j : -1)).filter(j => j >= 0);
    const rc = rate && !wide ? sheet.labels.cols.findIndex(c => c && c.role === 'date') : -1;   /* one rate per unit: the times of the readings */
    /* the second question, covariates, blocks, and every thing allowed for (role kind, covariate, start: sex, genotype, baseline, batch) are data of the analysis: in Table S1, so the deposited data reproduce it (science review, job report-routes) */
    const kinds = wide ? [] : (sheet.labels.cols || []).map((c, j) => (c && (c.role === 'kind' || c.role === 'start') && j !== idc && j !== g && j !== w.holder && !cols.includes(j) ? j : -1)).filter(j => j >= 0);
    const covs = wide ? [] : (sheet.labels.cols || []).map((c, j) => (c && c.role === 'covariate' && j !== idc && j !== g && j !== w.holder && !cols.includes(j) ? j : -1)).filter(j => j >= 0);
    const findIdCol = (cur, exclude) => {
      if (cur >= 0) return cur;
      const exSet = new Set((exclude || []).filter(j => j >= 0));
      const lc = (sheet && sheet.labels && sheet.labels.cols) || [];
      const byRole = lc.findIndex((c, j) => c && c.role === 'id' && !exSet.has(j));
      if (byRole >= 0) return byRole;
      return t.cols.findIndex((c, j) => !exSet.has(j) && ((m[j] && m[j].holds === 'ID') || /^(id|subject|larva|mouse|mice|sample|participant|patient|plant|well|unit|code|animal|specimen|item)(_id|\s*id)?$/i.test(String(c.name || '').trim())));
    };
    const idcS1 = findIdCol(idc, [...(wide ? js : cols), g, dc, ...covs]);
    const wideMeta = wide ? t.cols.map((c, j) => j).filter(j => j !== idcS1 && !js.includes(j) && t.cols[j].cells.slice(0, t.rows).some(v => String(v == null ? '' : v).trim() !== '')) : [];
    const tcols = (wide ? [idcS1, ...wideMeta, ...js] : [idcS1, nested || runs.some(ownCluster) ? w.holder : -1, g, ...kinds, dc >= 0 ? dc : rc, ...covs, ...cols, ...evs]).filter((j, idx, arr) => j >= 0 && arr.indexOf(j) === idx);
    /* one rate per unit: the units entered are the ids (within their holder), never the readings */
    const rateKeys = rate && idc >= 0 ? new Set(rows.map(r => (nested ? cell(w.holder, r) + '\u0001' : '') + cell(idc, r)).filter(k => k.replace('\u0001', ''))) : null;
    const outMark = k => (k && (k.kind === 'out' || k.kind === 'died') ? k : null);
    const entered0 = rateKeys && !anyNested ? rateKeys.size : apart ? rows.reduce((n, r) => n + js.filter(j => cell(j, r) || outMark(X.mark(t, r, j))).length, 0) : anyNested ? (gaps ? gaps.entered : runs[0].run.unit.n) : !wide && withinKind(tid) && idc >= 0 ? new Set(rows.map(r => cell(idc, r)).filter(Boolean)).size : rows.length;
    /* a model with the holder as its own cluster analyses the rows themselves (the units said are the rows, the holders beside); a unit dropped by the rate (fewer than 2 distinct times) is one the ledger does not see, so it is added */
    const ledgerSub = acct && runs.some(ownCluster) && runs[0].run.ledger.subunits ? runs[0].run.ledger.subunits.entered : null;
    const entered = acct ? (ledgerSub != null ? ledgerSub : acct.entered) : entered0;   /* the rate's ledger counts the units dropped for fewer than 2 distinct times (handover.js rateRun) */
    const shownIds = anyNested ? [...new Set(rows.map(r => cell(nestCol, r)).filter(Boolean))] : [...new Set(ids)];
    const duplicateIds = runs.flatMap(r => (r.run.ok && Array.isArray(r.run.notes) ? r.run.notes.filter(x => x && x.code === 'duplicate_ids' && Array.isArray(x.value)).flatMap(x => x.value) : []));
    const data = {
      entered, ids: shownIds.length > 2 ? tr('{a} to {b}', { a: shownIds[0], b: shownIds[shownIds.length - 1] }) : shownIds.join(', '),
      measuredNoun: (wide ? js : measured).length && (wide ? js : measured).every(j => MASS.test(unitShort(m[j].unit))) ? tr('weights') : tr('values'),
      measured: wide ? [chosen[0].name] : rate ? chosen.map(x => x.name) : measured.map(nameOf), leftOut, duplicateIds: duplicateIds.length ? duplicateIds : undefined,
      ledgers: acct ? acct.ledgers : undefined, ledgerWarnings: acct && acct.warnings.length ? acct.warnings : undefined,   /* one rate per unit: Table S1 holds the readings of the measure */
      software: { tally: root.Stats && root.Stats.VERSION, engine: root.TallyEngine && root.TallyEngine.VERSION },
      runs: root.TallyResult && root.TallyResult.runs ? root.TallyResult.runs(p) : undefined,
      tallysChoice: pk,
      table: { columns: tcols.map(j => (j === idcS1 ? { name: subj ? cap(subj.one) : ex ? cap(ex.unit.one) : short(j) } : j === g || j === dc || j === rc || kinds.includes(j) || wideMeta.includes(j) || ((nested || runs.some(ownCluster)) && j === w.holder) ? { name: short(j) } : { name: short(j), unit: unitShort(m[j].unit), decimals: decOf(j) })),
        rows: rows.map(r => tcols.map(j => cell(j, r))) },
    };
    /* Figure S1, the data behind a calculated measure: its two sources, per row used (the sheet's own values) */
    const calcM = chosen.find(x => m[x.col].calc && m[x.col].calc.op === 'ratio100');
    let behind = null;
    if (calcM) {
      const ca = m[calcM.col].calc.a, cb = m[calcM.col].calc.b, num = v => (/^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/.test(v) ? +v : NaN);
      const lrun = runs.find(q => q.key === calcM.key), outRows = new Set(lrun && lrun.run.ledger ? lrun.run.ledger.omittedUnits.flatMap(u => u.rows) : []);
      const use = rows.filter(r => !outRows.has(r) && Number.isFinite(num(cell(ca, r))) && Number.isFinite(num(cell(cb, r))));
      behind = { measure: calcM.key, a: { name: nameOf(ca), unit: unitShort(m[ca].unit) }, b: { name: nameOf(cb), unit: unitShort(m[cb].unit) },
        groups: order.map(n => ({ name: n, values: use.filter(r => cell(g, r) === n).map(r => num(cell(ca, r))) })).filter(x => x.values.length),
        points: use.map(r => ({ x: num(cell(cb, r)), y: num(cell(ca, r)) })) };
    }
    /* what the hand-over warns of how the study was run, each code once (the measures share one sheet) */
    const warnings = [...new Set(runs.flatMap(r => (r.run.ok && Array.isArray(r.run.warnings) ? r.run.warnings : [])))].filter(c => own(SAY().warningWords, c));
    /* the notes of how it was run that the pages say (engine-adapter.js noteWords), each code once */
    const notes = [...new Set(runs.flatMap(r => (r.run.ok && Array.isArray(r.run.notes) ? r.run.notes.map(x => x && x.code) : [])))].filter(c => own(SAY().noteWords, c));
    return Object.assign({ plan, data, runs, behind, warnings, notes, test: { id: tid, control }, groupCol: wide ? -1 : g, xTitle: !wide && NM ? NM.given(t, g) : '' }, anyNested ? { nested: true } : null);
  }
  /* the person's name for the report's front matter: the one set in Tally now (Help > Your name; dashboard.js), else the
     one on the sealed plan (plan-seal.js record.person); '' when none, and then the report says nothing */
  /* the words for one unit: the plan's, or the field's own words the right panel kept when its read-back was confirmed
     (panel.js keepWords), so a study with no plan answers is not "units" (job field-words, fault 8, 3 Dec 2026) */
  const subjOf = a => (root.TallyPlan && (a.org || a.subject) ? root.TallyPlan.subj(a) : null);
  /* how the units were kept: the plan's own answer, else the datasheet's ("Did any {subject} share a {holder}?" answered
     No in the right panel, panel.js C11: each was kept alone; job field-words, fault 8) */
  function housingOf(a, ex, sheet) {
    if (ex) return ex.housing;
    if (a.share === 'no') return 'alone';
    if (a.share === 'yes') return 'shared';
    return undefined;
  }
  function authorOf(p) {
    const D = root.TallyDash, now = D ? (typeof D.name === 'function' ? D.name() : typeof D.prefs === 'function' ? (D.prefs() || {}).name : '') : '';
    const sealed = p && p.plan && p.plan.sealed && p.plan.sealed.record ? p.plan.sealed.record.person : '';
    return String(now || sealed || '').replace(/[\r\n\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, 80);
  }
  /* two measurements of each unit (a correlation): one run of the pair, the first measurement column as x (families/correlation.js
     gather), the units with a value missing left out by the hand-over and counted by it (unit.leftMissing) */
  function pairInputs(t, p, X, sheet, w, a, ex, tid, shown, an) {
    const H = root.TallyHandover || require('./handover.js'), m = t.meta.cols, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim();
    const notRun = tr('The planned test has not been run yet. Run it on the Result page: the report is written from that result.');
    if (shown && an && an.id !== shown && !pickedOf(p, an)) return { reason: notRun };
    if (!shown && an && (!an.id || !an.canRun)) return { reason: notRun };
    if (!w.ok || (w.measures || []).length < 2) return { reason: tr('Mark two measurement columns in the datasheet.') };
    const [jx, jy] = w.measures, fc = a.flow && a.flow.choice;
    const idc = w.id >= 0 ? w.id : t.cols.findIndex((c, j) => j !== jx && j !== jy && (((sheet.labels.cols || [])[j] && sheet.labels.cols[j].role === 'id') || (m[j] && m[j].holds === 'ID') || /^(id|subject|larva|mouse|mice|sample|participant|patient|plant|well|unit|code|animal|specimen|item)(_id|\s*id)?$/i.test(String(c.name || '').trim())));
    const run = H.build({ cols: sheet.cols, labels: sheet.labels, chosen: chosenFor(p, tid, fc, pickedOf(p, an), { id: tid, k: 1 }), options: {} });
    if (!run.ok) return { reason: SAY().stopWords(run, tr) };
    if (run.unit.averaged || run.unit.n < run.unit.rows) return { reason: sharedWords() };
    const why = leftReason(run); if (why) return { reason: why };
    const short = j => t.cols[j].name.replace(/\s*\([^)]*\)\s*$/, ''), NM = root.TallyNames || (typeof require === 'function' ? require('./names.js') : null), nameOf = j => (NM && NM.nameOf(t, j)) || (m[j] && m[j].holds === 'Measurement' && m[j].what ? cap(m[j].what) : short(j));
    const rows = [];
    for (let r = 0; r < t.rows; r++) if (cell(jx, r) || cell(jy, r)) rows.push(r);   /* a row with only an animal code is not entered (families/correlation.js gather) */
    const leftOut = [];
    for (const r of rows) { const k = X.mark(t, r, jx) || X.mark(t, r, jy) || (idc >= 0 ? X.mark(t, r, idc) : null);
      if (k && (k.kind === 'out' || k.kind === 'died')) leftOut.push({ id: idc >= 0 ? cell(idc, r) : String(r + 1), group: '', entirely: true, from: '', reason: k.text || '' }); }
    const subj = subjOf(a), org = orgOf(a);
    const ids = [...new Set(idc >= 0 ? rows.map(r => cell(idc, r)).filter(Boolean) : [])];
    const tcols = [idc, jx, jy].filter(j => j >= 0);
    const plan = {
      title: p.name,
      author: authorOf(p) || undefined, species: ex ? ex.species : org || undefined, latin: latinOf(t, X, ex, org), unit: ex ? ex.unit : subj || undefined,
      housing: housingOf(a, ex, sheet), kept: ex ? ex.kept : undefined,
      measures: [{ key: 'm' + jx, name: nameOf(jy), unit: unitShort(m[jy] && m[jy].unit), decimals: Math.max(decimalsOf(X, t, jx), decimalsOf(X, t, jy)) }],
      primary: 'm' + jx,
      sizingSentence: sizingLine(p) || undefined,
      sealed: p.plan && p.plan.sealed ? { at: p.plan.sealed.at, fingerprint: p.plan.sealed.sha256, dataEntered: p.plan.sealed.record && p.plan.sealed.record.dataEntered != null ? p.plan.sealed.record.dataEntered : null, plannedN: p.plan.sealed.record && p.plan.sealed.record.answers ? plannedNOf(p.plan.sealed.record.answers) : undefined } : undefined,
    };
    const data = {
      entered: rows.length, ids: ids.length > 2 ? tr('{a} to {b}', { a: ids[0], b: ids[ids.length - 1] }) : ids.join(', '), measuredNoun: tr('values'),
      measured: [nameOf(jx), nameOf(jy)], leftOut,
      software: { tally: root.Stats && root.Stats.VERSION, engine: root.TallyEngine && root.TallyEngine.VERSION },
      runs: root.TallyResult && root.TallyResult.runs ? root.TallyResult.runs(p) : undefined,
      tallysChoice: pickedOf(p, an),
      table: { columns: tcols.map(j => (j === idc ? { name: subj ? cap(subj.one) : ex ? cap(ex.unit.one) : short(j) } : { name: short(j), unit: unitShort(m[j] && m[j].unit), decimals: decimalsOf(X, t, j) })),
        rows: rows.map(r => tcols.map(j => cell(j, r))) },
    };
    const warnings = (Array.isArray(run.warnings) ? run.warnings : []).filter(c => own(SAY().warningWords, c));
    const notes = [...new Set((Array.isArray(run.notes) ? run.notes : []).map(x => x && x.code))].filter(c => own(SAY().noteWords, c));
    withLedger(data, ledgerAccount([{ key: 'm' + jx, name: plan.measures[0].name, run }], true));
    /* the correlation's own gather does not enter a row with only an animal code (families/correlation.js): the ledger counts it as a unit with its values missing, so it is taken off the entered here */
    if (run.ledger) data.entered -= (run.ledger.omittedUnits || []).filter(u => u.reason === 'blank' && u.rows.every(r => !cell(jx, r) && !cell(jy, r))).length;
    return { plan, data, runs: [{ key: 'm' + jx, run }], behind: null, warnings, notes, test: { id: tid, control: '' } };
  }
  /* a designed experiment (families/doe.js; job stats-g3-s2): one row a run, the measurement and the factors picked on the "You chose" page, as pairInputs */
  /* free: a test that reads only the columns picked, with no measurement column (families/mixture.js: robust_parameter_design, d_optimal_design; job stats-g3-s3) */
  const famOf = tid => { const F = root.TallyResultFamilies || (typeof require === 'function' ? require('./families/registry.js') : null); return (F && F.of(tid)) || null; };
  const idHeadOf = tid => { const f = famOf(tid); return f && typeof f.idHead === 'string' ? f.idHead : 'Run'; };
  /* a family whose rows are the plan's own units (families/models.js unitOfPlan, job stats-g8-s1): the noun the Result page uses, never "run" */
  const freeUnit = (tid, a) => { const f = famOf(tid); return f && f.unitOfPlan && root.TallyPlan ? (f.rowWords ? f.rowWords(a, tr, () => root.TallyPlan) : root.TallyPlan.subj(a)) : { one: tr('run'), many: tr('runs') }; };
  function runInputs(t, p, X, sheet, w, a, ex, tid, shown, an, free) {
    const H = root.TallyHandover || require('./handover.js'), m = t.meta.cols, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim();
    const notRun = tr('The planned test has not been run yet. Run it on the Result page: the report is written from that result.');
    if (shown && an && an.id !== shown && !pickedOf(p, an)) return { reason: notRun };
    if (!shown && an && (!an.id || !an.canRun)) return { reason: notRun };
    if (!free && !w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const y = free ? -1 : w.measure, idc = free ? -1 : w.id, fc = a.flow && a.flow.choice;
    /* a family's own options from the project (job stats-g5-s1: a family of P values, the plan's alpha and its sealed screening mark, read only from a
       seal that matches its fingerprint and was made before the data; buildOptions, checked first in docs) */
    const run = H.build({ cols: sheet.cols, labels: sheet.labels, chosen: chosenFor(p, tid, fc, pickedOf(p, an), { id: tid, factors: 'one', k: 0 }), options: famOptions(p, tid) });
    if (!run.ok) return { reason: SAY().stopWords(run, tr) };
    const why = leftReason(run); if (why) return { reason: why };
    const short = j => t.cols[j].name.replace(/\s*\([^)]*\)\s*$/, ''), NM = root.TallyNames || (typeof require === 'function' ? require('./names.js') : null), nameOf = j => (NM && NM.nameOf(t, j)) || (m[j] && m[j].holds === 'Measurement' && m[j].what ? cap(m[j].what) : short(j));
    const fs = ((run.unit.design && run.unit.design.factors) || []).map(n => t.cols.findIndex(c => String(c.name).trim() === String(n).trim())).filter(j => j >= 0);
    const preds = ((run.unit.design && run.unit.design.predictors) || []).concat((run.unit.design && run.unit.design.covariates) || []).map(n => t.cols.findIndex(c => String(c.name).trim() === String(n).trim())).filter(j => j >= 0);
    const outIdx = run.unit.design && run.unit.design.outcome ? t.cols.findIndex(c => String(c.name).trim() === String(run.unit.design.outcome).trim()) : -1;
    const yCol = outIdx >= 0 ? outIdx : y;
    const extraCols = fs.length ? fs : preds;
    const rs = ((run.unit.design && run.unit.design.responses) || []).map(n => t.cols.findIndex(c => String(c.name).trim() === String(n).trim())).filter(j => j >= 0), read = extraCols.concat(rs);
    const rows = [];
    for (let r = 0; r < t.rows; r++) if (free ? read.some(j => cell(j, r)) : cell(yCol, r) || extraCols.some(j => cell(j, r))) rows.push(r);
    const leftOut = [];
    for (const r of rows) { const k = free ? read.map(j => X.mark(t, r, j)).find(Boolean) : X.mark(t, r, yCol) || (idc >= 0 ? X.mark(t, r, idc) : null);
      if (k && (k.kind === 'out' || k.kind === 'died')) leftOut.push({ id: idc >= 0 ? cell(idc, r) : String(r + 1), group: '', entirely: true, from: '', reason: k.text || '' }); }
    const ids = [...new Set(idc >= 0 ? rows.map(r => cell(idc, r)).filter(Boolean) : [])];
    const tcols = free ? read : [idc, ...extraCols, yCol].filter((j, idx, arr) => j >= 0 && arr.indexOf(j) === idx);
    /* a robust design's results are one measurement under several settings: named once, by the first result column without its number; a design has none */
    const y0 = free ? (rs.length ? rs[0] : -1) : yCol, mName = free ? (y0 >= 0 ? short(y0).replace(/[\s_-]*\d+$/, '') || short(y0) : tr('Design')) : nameOf(yCol), mKey = free ? 'm0' : 'm' + yCol;
    const plan = {
      title: p.name, author: authorOf(p) || undefined, unit: freeUnit(tid, a), housing: housingOf(a, ex, sheet),
      measures: [{ key: mKey, name: mName, unit: y0 >= 0 ? unitShort(m[y0] && m[y0].unit) : '', decimals: y0 >= 0 ? decimalsOf(X, t, y0) : 0 }], primary: mKey,
      sealed: p.plan && p.plan.sealed ? { at: p.plan.sealed.at, fingerprint: p.plan.sealed.sha256, dataEntered: p.plan.sealed.record && p.plan.sealed.record.dataEntered ? p.plan.sealed.record.dataEntered : 0 } : null,
    };
    const data = {
      entered: rows.length, ids: ids.length > 2 ? tr('{a} to {b}', { a: ids[0], b: ids[ids.length - 1] }) : ids.join(', '), measuredNoun: tr('values'),
      measured: !free && preds.length ? [...preds, yCol].map(nameOf) : undefined, leftOut,
      software: { tally: root.Stats && root.Stats.VERSION, engine: root.TallyEngine && root.TallyEngine.VERSION },
      runs: root.TallyResult && root.TallyResult.runs ? root.TallyResult.runs(p) : undefined, tallysChoice: pickedOf(p, an),
      /* the id column's heading: the family's own (families/padjust.js idHead 'Test', job stats-g5-s1), else a run */
      table: { columns: tcols.map(j => (j === idc ? { name: idHeadOf(tid) === 'Test' ? tr('Test') : famOf(tid) && famOf(tid).unitOfPlan ? short(j) : tr('Run') } : { name: short(j), unit: unitShort(m[j] && m[j].unit), decimals: decimalsOf(X, t, j) })), rows: rows.map(r => tcols.map(j => cell(j, r))) },
    };
    const warnings = (Array.isArray(run.warnings) ? run.warnings : []).filter(c => own(SAY().warningWords, c));
    const notes = [...new Set((Array.isArray(run.notes) ? run.notes : []).map(x => x && x.code))].filter(c => own(SAY().noteWords, c));
    withLedger(data, ledgerAccount([{ key: mKey, name: mName, run }], true));
    return { plan, data, runs: [{ key: mKey, run }], behind: null, warnings, notes, test: { id: tid, control: '' } };
  }
  /* one column held against a reference value (families/onesample.js gather): one run of the column the plan names (else the first
     measurement column), the value the questions set given by the hand-over, the units with a value missing left out and counted by it */
  /* the options a family adds for the hand-over from the project (families/registry.js buildOptions; the binomial test's expected share) */
  /* job stats-g5-s3: a test of groups whose family asks for its own options in the report too (families/meanscompare.js reportOptions: the plan's alpha
     and what the sealed plan set before the data), so the report says what the Result page says */
  const ownOptions = (p, id) => { const F = root.TallyResultFamilies || (typeof require === 'function' ? require('./families/registry.js') : null), f = F && F.of(id); return f && f.reportOptions === true && f.buildOptions ? f.buildOptions(p) || {} : {}; };
  const famOptions = (p, id) => { const F = root.TallyResultFamilies || (typeof require === 'function' ? require('./families/registry.js') : null), f = F && F.of(id); return f && f.buildOptions ? f.buildOptions(p) || {} : {}; };
  /* the tests from summary statistics (job stats-g2-s2, 10 Dec 2026; families/summary.js): the hand-over's run of the typed numbers (handover.js
     summaryRun), the groups' numbers as the data table, no ids and no one left out */
  function summaryInputs(p, a, ex, sheet, shown, an) {
    const H = root.TallyHandover || require('./handover.js'), tid = 'fromsummary', fc = a.flow && a.flow.choice;
    if (shown && an && an.id !== shown && !pickedOf(p, an)) return { reason: tr('The planned test has not been run yet. Run it on the Result page: the report is written from that result.') };
    const run = H.build({ cols: sheet.cols, labels: sheet.labels, chosen: chosenFor(p, tid, fc, pickedOf(p, an), { id: tid }), options: {} });
    if (!run.ok) return { reason: SAY().stopWords(run, tr) };
    const g = run.input.groups, name = String(a.measure || '').trim() || tr('Measurement'), subj = subjOf(a), org = String(a.org || '').trim().toLowerCase();
    const places = v => { const q = String(v); return /e/i.test(q) ? 3 : (q.split('.')[1] || '').length; }, dec = Math.min(3, Math.max(1, ...g.flatMap(x => [x.mean, x.sd]).map(places)));
    const plan = { title: p.name, author: authorOf(p) || undefined, species: ex ? ex.species : org || undefined, unit: ex ? ex.unit : subj || undefined,
      measures: [{ key: 'm0', name, unit: '', decimals: dec }], primary: 'm0',
      sizingSentence: sizingLine(p) || undefined,
      sealed: p.plan && p.plan.sealed ? { at: p.plan.sealed.at, fingerprint: p.plan.sealed.sha256, dataEntered: p.plan.sealed.record ? (p.plan.sealed.record.dataEntered ?? null) : null, plannedN: p.plan.sealed.record && p.plan.sealed.record.answers ? p.plan.sealed.record.answers.n : undefined } : undefined };
    const data = { entered: g.length, ids: '', measuredNoun: tr('summary statistics'), measured: [name], leftOut: [],
      software: { tally: root.Stats && root.Stats.VERSION, engine: root.TallyEngine && root.TallyEngine.VERSION },
      runs: root.TallyResult && root.TallyResult.runs ? root.TallyResult.runs(p) : undefined, tallysChoice: pickedOf(p, an),
      table: { columns: [{ name: tr('Group') }, { name: tr('Mean'), unit: '', decimals: dec }, { name: tr('SD'), unit: '', decimals: dec }, { name: 'n' }], rows: g.map(x => [x.name, String(x.mean), String(x.sd), String(x.n)]) } };
    return { plan, data, runs: [{ key: 'm0', run }], behind: null, warnings: [], notes: [], test: { id: tid, control: '' } };
  }
  /* the typed mixture designs (job stats-g3-s4, 14 Dec 2026; families/mixture.js): the hand-over's run of the numbers typed on the "You chose" page, which are the data table; no one left out */
  function typedDesignInputs(p, a, ex, sheet, shown, an, tid) {
    const H = root.TallyHandover || require('./handover.js'), fc = a.flow && a.flow.choice;
    if (shown && an && an.id !== shown && !pickedOf(p, an)) return { reason: tr('The planned test has not been run yet. Run it on the Result page: the report is written from that result.') };
    const run = H.build({ cols: sheet.cols, labels: sheet.labels, chosen: chosenFor(p, tid, fc, pickedOf(p, an), { id: tid }), options: {} });
    if (!run.ok) return { reason: SAY().stopWords(run, tr) };
    const d = run.unit.design, org = String(a.org || '').trim().toLowerCase();
    const plan = { title: p.name, author: authorOf(p) || undefined, species: ex ? ex.species : org || undefined, unit: freeUnit(tid, a),
      measures: [{ key: 'm0', name: tr('Design'), unit: '', decimals: 0 }], primary: 'm0', sizingSentence: sizingLine(p) || undefined,
      sealed: p.plan && p.plan.sealed ? { at: p.plan.sealed.at, fingerprint: p.plan.sealed.sha256, dataEntered: p.plan.sealed.record ? (p.plan.sealed.record.dataEntered ?? null) : null, plannedN: p.plan.sealed.record && p.plan.sealed.record.answers ? p.plan.sealed.record.answers.n : undefined } : undefined };
    const table = tid === 'extreme_vertices_design'
      ? { columns: [{ name: tr('Component') }, { name: tr('Lowest proportion') }, { name: tr('Highest proportion') }], rows: d.factors.map((n, i) => [n, String(d.lower[i]), String(d.upper[i])]) }
      : { columns: [{ name: tr('Setting') }, { name: tr('Value') }], rows: [[tr('Components'), String(d.factors.length)], [tr('Design'), d.kind === 'centroid' ? tr('Simplex centroid') : tr('Simplex lattice')]].concat(d.kind === 'centroid' ? [] : [[tr('Degree'), String(d.degree)], [tr('Overall centroid added'), d.centroid ? tr('Yes') : tr('No')]]) };
    const data = { entered: 0, ids: '', measuredNoun: tr('typed numbers'), measured: [tr('Design')], leftOut: [],
      software: { tally: root.Stats && root.Stats.VERSION, engine: root.TallyEngine && root.TallyEngine.VERSION },
      runs: root.TallyResult && root.TallyResult.runs ? root.TallyResult.runs(p) : undefined, tallysChoice: pickedOf(p, an), table };
    return { plan, data, runs: [{ key: 'm0', run }], behind: null, warnings: [], notes: [], test: { id: tid, control: '' } };
  }
  /* the E-value (job stats-g9-s1, 11 Dec 2026; families/causalmodels.js): the hand-over's run of the typed numbers (handover.js g9Evalue), no data table and no one left out */
  function evalueInputs(p, a, ex, sheet, shown, an) {
    const H = root.TallyHandover || require('./handover.js'), tid = 'e_value', fc = a.flow && a.flow.choice;
    if (shown && an && an.id !== shown && !pickedOf(p, an)) return { reason: tr('The planned test has not been run yet. Run it on the Result page: the report is written from that result.') };
    const run = H.build({ cols: sheet.cols, labels: sheet.labels, chosen: chosenFor(p, tid, fc, pickedOf(p, an), { id: tid }), options: {} });
    if (!run.ok) return { reason: SAY().stopWords(run, tr) };
    const name = tr('Estimate'), org = String(a.org || '').trim().toLowerCase();
    const plan = { title: p.name, author: authorOf(p) || undefined, species: ex ? ex.species : org || undefined, unit: ex ? ex.unit : subjOf(a) || undefined,
      measures: [{ key: 'm0', name, unit: '', decimals: 2 }], primary: 'm0', sizingSentence: sizingLine(p) || undefined,
      sealed: p.plan && p.plan.sealed ? { at: p.plan.sealed.at, fingerprint: p.plan.sealed.sha256, dataEntered: p.plan.sealed.record ? (p.plan.sealed.record.dataEntered ?? null) : null, plannedN: p.plan.sealed.record && p.plan.sealed.record.answers ? p.plan.sealed.record.answers.n : undefined } : undefined };
    const g = [[tr('Estimate'), String(run.input.estimate)]].concat(run.input.lower !== undefined ? [[tr('Lower limit'), String(run.input.lower)], [tr('Upper limit'), String(run.input.upper)]] : [], run.input.se !== undefined ? [[tr('Standard error'), String(run.input.se)]] : []);
    const data = { entered: 0, ids: '', measuredNoun: tr('typed numbers'), measured: [name], leftOut: [],
      software: { tally: root.Stats && root.Stats.VERSION, engine: root.TallyEngine && root.TallyEngine.VERSION },
      runs: root.TallyResult && root.TallyResult.runs ? root.TallyResult.runs(p) : undefined, tallysChoice: pickedOf(p, an),
      table: { columns: [{ name: tr('Number') }, { name: tr('Value') }], rows: g } };
    return { plan, data, runs: [{ key: 'm0', run }], behind: null, warnings: [], notes: [], test: { id: tid, control: '' } };
  }
  /* counts and readings of a laboratory sample (job stats-g11-s1, 11 Dec 2026; families/labcounts.js): the hand-over's own run of the picks, its rows as the table; nothing here reads a column itself */
  function labInputs(p, a, ex, sheet, shown, an, tid) {
    const H = root.TallyHandover || require('./handover.js'), fc = a.flow && a.flow.choice;
    if (shown && an && an.id !== shown && !pickedOf(p, an)) return { reason: tr('The planned test has not been run yet. Run it on the Result page: the report is written from that result.') };
    const run = H.build({ cols: sheet.cols, labels: sheet.labels, chosen: chosenFor(p, tid, fc, pickedOf(p, an), { id: tid }), options: {} });
    if (!run.ok) return { reason: SAY().stopWords(run, tr) };
    const name = { cfu_count: tr('Colony count'), mpn: tr('Positive tubes'), cell_counts: tr('Cells counted'), od_calibration: tr('Reading'), plate_quality: tr('Well value'), b_score: tr('Well value'), qpcr_efficiency: tr('Cq'), qpcr_normalise: tr('Cq'), interaction_interval: tr('Outcome'), conjoint_amce: tr('Outcome'), mediation: tr('Outcome'), mediation_parallel: tr('Outcome'), mediation_serial: tr('Outcome'), moderated_mediation: tr('Outcome'), moderated_mediation_second: tr('Outcome'), binding_saturation: tr('Response'), binding_competitive: tr('Response'), binding_association: tr('Response'), binding_dissociation: tr('Response'), schild: tr('Response'), operational_model: tr('Response'), dose_biphasic: tr('Response'), dose_bell: tr('Response'), inhibition: tr('Rate'), logisticgrowth: tr('Response'), 'curve-form': tr('Response'), user_equation_fit: tr('Response'), linearplateau: tr('Response'), quadraticplateau: tr('Response'), von_bertalanffy: tr('Response'), doseresponse: tr('Response'), 'ic50-rules': tr('Response'), 'ic50-relative': tr('Response'), 'ic50-absolute': tr('Response'), 'ic50-across-runs': tr('IC50'), 'curve-parameter-test': tr('Response'), curve_residual_tests: tr('Response'), curve_robust: tr('Response'), curve_poisson: tr('Count'), plate_normalise: tr('Reading'), standard_curve_interpolation: tr('Reading'), curve_area: tr('y value'), curve_smooth: tr('y value'), curve_derivative: tr('y value'), benchmark_dose: tr('Response'), parallelline: tr('Response'), sloperatio: tr('Response'), drug_synergy: tr('Response') }[tid], org = String(a.org || '').trim().toLowerCase(), q = run.input;
    const plan = { title: p.name, author: authorOf(p) || undefined, species: ex ? ex.species : org || undefined, unit: ex ? ex.unit : subjOf(a) || undefined,
      measures: [{ key: 'm0', name, unit: '', decimals: 2 }], primary: 'm0', sizingSentence: sizingLine(p) || undefined,
      sealed: p.plan && p.plan.sealed ? { at: p.plan.sealed.at, fingerprint: p.plan.sealed.sha256, dataEntered: p.plan.sealed.record ? (p.plan.sealed.record.dataEntered ?? null) : null, plannedN: p.plan.sealed.record && p.plan.sealed.record.answers ? p.plan.sealed.record.answers.n : undefined } : undefined };
    const st = v => String(v);
    let columns, rows = [];
    if (tid === 'cfu_count') { columns = [{ name: tr('Dilution') }, { name: tr('Count') }, { name: tr('Amount plated (mL)') }]; rows = q.plates.map(x => [st(x.dilution), st(x.count), st(x.volume)]); }
    else if (tid === 'mpn') { columns = [{ name: tr('Tubes') }, { name: tr('Positive') }, { name: tr('Sample in each tube') }]; rows = q.levels.map(x => [st(x.tubes), st(x.positive), st(x.volume)]); }
    else if (tid === 'cell_counts') {
      columns = [{ name: tr('Number') }, { name: tr('Value') }];
      if (q.squares) rows.push([tr('Counts of large squares'), q.squares.join(', ').slice(0, 200)], [tr('Dilution factor'), st(q.dilution)]);
      if (q.live !== undefined) rows.push([tr('Live cells'), st(q.live)], [tr('Dead cells'), st(q.dead)]);
      if (q.counts) rows.push([tr('First count: time, cells'), st(q.counts.t1) + ', ' + st(q.counts.n1)], [tr('Second count: time, cells'), st(q.counts.t2) + ', ' + st(q.counts.n2)]);
    } else if (tid === 'plate_quality') {
      const wn = x => { const r = x.row; return (r <= 26 ? String.fromCharCode(64 + r) : 'A' + String.fromCharCode(64 + r - 26)) + x.column; };
      columns = [{ name: tr('Well') }, { name: tr('Value') }, { name: tr('Role') }]; rows = q.wells.map(x => [wn(x), st(x.value), st(x.role)]);
    } else if (tid === 'b_score') {
      const wn = x => { const r = x.row; return (r <= 26 ? String.fromCharCode(64 + r) : 'A' + String.fromCharCode(64 + r - 26)) + x.column; };
      columns = [{ name: tr('Plate') }, { name: tr('Well') }, { name: tr('Value') }]; rows = q.wells.map(x => [x.plate === undefined ? '1' : st(x.plate).slice(0, 80), wn(x), st(x.value)]);
    } else if (tid === 'qpcr_efficiency') {
      const lv = run.unit && run.unit.design && run.unit.design.levels || [];
      columns = [{ name: tr('Amount') }, { name: tr('Wells') }, { name: tr('Mean Cq') }]; rows = lv.map(l => [st(l.amount), st(l.wells), st(l.mean)]);
    } else if (['interaction_interval', 'conjoint_amce', 'mediation', 'mediation_parallel', 'mediation_serial', 'moderated_mediation', 'moderated_mediation_second'].includes(tid)) {
      /* job stats-g9-s2 (families/interactions.js): the rows the hand-over read, each column under the name of the sheet's column */
      const dz = run.unit && run.unit.design || {}, cc = [], put = (nm, v) => { if (Array.isArray(v)) cc.push([String(nm).slice(0, 80), v]); };
      if (tid === 'interaction_interval') { put(dz.outcome, q.y); put(dz.x, q.x); put(dz.modifier, q.group || q.moderator); (dz.covariates || []).forEach((n, i) => put(n, q.covariates && q.covariates['c' + (i + 1)])); }
      else if (tid === 'conjoint_amce') { put(dz.outcome, q.outcome); put(dz.respondent, q.respondent); (dz.attributes || []).forEach((n, i) => put(n, q.attributes && q.attributes['a' + (i + 1)])); }
      else { put(dz.x, q.x); (dz.mediators || []).forEach((n, i) => put(n, Array.isArray(q.m) ? q.m : q.m && q.m['m' + (i + 1)])); put(dz.outcome, q.y); if (dz.moderator) put(dz.moderator, q.w); (dz.covariates || []).forEach((n, i) => put(n, q.covariates && q.covariates['c' + (i + 1)])); }
      columns = cc.map(c => ({ name: c[0] })); rows = (cc[0] ? cc[0][1] : []).map((_, r) => cc.map(c => st(c[1][r])));
    } else if (['ic50-rules', 'ic50-relative', 'ic50-absolute', 'ic50-across-runs', 'curve-parameter-test', 'curve_residual_tests', 'curve_robust', 'curve_poisson'].includes(tid)) {
      /* job stats-g10-s3 (families/curvetests.js): the rows the hand-over read, each column under the name of the sheet's column */
      const dz = run.unit && run.unit.design || {}, cc = [], put = (nm, v) => { if (Array.isArray(v)) cc.push([String(nm).slice(0, 80), v]); };
      if (tid === 'ic50-across-runs') put(dz.x, q.values); else { put(dz.x, q.x); put(dz.y, q.y); if (tid === 'curve_poisson' && dz.exposure) put(dz.exposure, q.exposure); }
      columns = cc.map(c => ({ name: c[0] })); rows = (cc[0] ? cc[0][1] : []).map((_, r) => cc.map(c => st(c[1][r])));
    } else if (['inhibition', 'logisticgrowth', 'curve-form', 'user_equation_fit', 'linearplateau', 'quadraticplateau', 'von_bertalanffy', 'doseresponse'].includes(tid)) {
      /* job stats-g10-s2 (families/curveforms.js): the rows the hand-over read, each column under the name of the sheet's column */
      const dz = run.unit && run.unit.design || {}, cc = [], put = (nm, v) => { if (Array.isArray(v)) cc.push([String(nm).slice(0, 80), v]); };
      if (tid === 'inhibition') { put(dz.x, q.substrate); put(dz.z, q.inhibitor); put(dz.y, q.rate); }
      else { put(dz.x, q.x || q.time || q.dose); put(dz.y, q.y || q.value); }
      columns = cc.map(c => ({ name: c[0] })); rows = (cc[0] ? cc[0][1] : []).map((_, r) => cc.map(c => st(c[1][r])));
    } else if (['binding_saturation', 'binding_competitive', 'binding_association', 'binding_dissociation', 'schild', 'operational_model', 'dose_biphasic', 'dose_bell'].includes(tid)) {
      /* job stats-g10-s1 (families/receptor.js): the rows the hand-over read, each column under the name of the sheet's column */
      const dz = run.unit && run.unit.design || {}, cc = [], put = (nm, v) => { if (Array.isArray(v)) cc.push([String(nm).slice(0, 80), v]); };
      if (tid === 'schild') { put(dz.x, q.antagonist); put(dz.y, q.doseRatio || q.ec50); }
      else if (tid === 'operational_model') { const xs = [], ys = [], cs = []; for (const c of q.curves || []) c.x.forEach((v, i) => { xs.push(v); ys.push(c.y[i]); cs.push(c.name); }); put(dz.x, xs); put(dz.y, ys); put(dz.curve, cs); }
      else { put(dz.xKind === 'conc' ? tr('log10 of {x}', { x: dz.x }) : dz.x, q.x); put(dz.y, q.y); }
      columns = cc.map(c => ({ name: c[0] })); rows = (cc[0] ? cc[0][1] : []).map((_, r) => cc.map(c => st(c[1][r])));
    } else if (tid === 'plate_normalise') {
      columns = [{ name: tr('Plate') }, { name: tr('Role') }, { name: tr('Reading') }]; rows = q.wells.map(x => [x.plate === undefined ? '1' : st(x.plate).slice(0, 80), st(x.role), st(x.value)]);
    } else if (tid === 'standard_curve_interpolation') {
      columns = [{ name: tr('Concentration') }, { name: tr('Reading') }]; rows = q.x.map((x, i) => [st(x), st(q.y[i])]).concat((q.unknowns || []).map(u => [tr('unknown') + ' ' + st(u.name).slice(0, 60), st(u.values.join('; '))]));
    } else if (tid === 'benchmark_dose') {
      columns = q.groups ? [{ name: tr('Dose') }, { name: tr('Subjects') }, { name: tr('Affected') }] : [{ name: tr('Dose') }, { name: tr('Measurement') }]; rows = q.groups ? q.groups.map(x => [st(x.dose), st(x.n), st(x.affected)]) : q.dose.map((x, i) => [st(x), st(q.response[i])]);
    } else if (tid === 'parallelline' || tid === 'sloperatio') {
      columns = [{ name: tr('Preparation') }, { name: tr('Dose') }, { name: tr('Response') }]; rows = q.prep.map((x, i) => [st(x).slice(0, 80), st(q.dose[i]), st(q.response[i])]);
    } else if (tid === 'drug_synergy') {
      columns = [{ name: tr('Dose of the first drug') }, { name: tr('Dose of the second drug') }, { name: tr('Response') }]; rows = q.rows.map(x => [st(x.doseA), st(x.doseB), st(x.response)]);
    } else if (tid === 'curve_area' || tid === 'curve_smooth' || tid === 'curve_derivative') {
      columns = [{ name: tr('x') }, { name: tr('y') }]; rows = q.x.map((x, i) => [st(x), q.y ? st(q.y[i]) : q.replicates ? st(q.replicates[i].join('; ')) : '']);
    } else if (tid === 'qpcr_normalise') {
      columns = [{ name: tr('Sample') }, { name: tr('Group') }, { name: tr('Gene') }, { name: tr('Cq') }]; rows = q.wells.map(x => [st(x.sample).slice(0, 80), st(x.group).slice(0, 80), st(x.gene).slice(0, 80), x.cq === null ? tr('Undetermined') : st(x.cq)]);
    } else {
      columns = [{ name: tr('Sample') }, { name: tr('Concentration') }, { name: tr('Reading') }];
      rows = q.x.map((x, i) => [tr('Standard {k}', { k: i + 1 }), st(x), st(q.y[i])]).concat((q.unknowns || []).map(u => [String(u.name).slice(0, 80), '', u.values.join(', ').slice(0, 200)]));
    }
    const data = { entered: (run.unit && fin0(run.unit.rows) ? run.unit.rows : 0) + (run.unit && fin0(run.unit.leftMissing) ? run.unit.leftMissing : 0), ids: '', measuredNoun: tr('counts and readings'), measured: [name], leftOut: [],
      software: { tally: root.Stats && root.Stats.VERSION, engine: root.TallyEngine && root.TallyEngine.VERSION },
      runs: root.TallyResult && root.TallyResult.runs ? root.TallyResult.runs(p) : undefined, tallysChoice: pickedOf(p, an),
      table: { columns, rows } };
    withLedger(data, ledgerAccount([{ key: 'm0', run, name }]));
    return { plan, data, runs: [{ key: 'm0', run }], behind: null, warnings: [], notes: [], test: { id: tid, control: '' } };
  }
  const fin0 = v => typeof v === 'number' && Number.isFinite(v);
  function oneInputs(t, p, X, sheet, a, ex, tid, shown, an) {
    const H = root.TallyHandover || require('./handover.js'), m = t.meta.cols, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim();
    const notRun = tr('The planned test has not been run yet. Run it on the Result page: the report is written from that result.');
    if (shown && an && an.id !== shown && !pickedOf(p, an)) return { reason: notRun };
    if (!shown && an && (!an.id || !an.canRun)) return { reason: notRun };
    const named = String(a.measure || '').trim();
    let w = H.find({ cols: sheet.cols, labels: sheet.labels, options: named ? { measure: named } : {} });
    if (!w.ok && w.reason === 'measure_not_found') w = H.find({ cols: sheet.cols, labels: sheet.labels, options: {} });
    if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const y = w.measure, idc = w.id, fc = a.flow && a.flow.choice;
    const run = H.build({ cols: sheet.cols, labels: sheet.labels, chosen: chosenFor(p, tid, fc, pickedOf(p, an), { id: tid, factors: 'one' }), options: Object.assign({ measure: t.cols[y].name }, famOptions(p, tid)) });
    if (!run.ok) return { reason: SAY().stopWords(run, tr) };
    if (run.unit.averaged || run.unit.n < run.unit.rows) return { reason: sharedWords() };
    const why = leftReason(run); if (why) return { reason: why };
    const short = j => t.cols[j].name.replace(/\s*\([^)]*\)\s*$/, ''), NM = root.TallyNames || (typeof require === 'function' ? require('./names.js') : null), nameOf = j => (NM && NM.nameOf(t, j)) || (m[j] && m[j].holds === 'Measurement' && m[j].what ? cap(m[j].what) : short(j));
    const rows = [];
    for (let r = 0; r < t.rows; r++) if (cell(y, r) || (idc >= 0 && cell(idc, r))) rows.push(r);   /* as the hand-over reads one column: a row with an animal code and no value is a unit with a value missing */
    const leftOut = [];
    for (const r of rows) { const k = X.mark(t, r, y) || (idc >= 0 ? X.mark(t, r, idc) : null);
      if (k && (k.kind === 'out' || k.kind === 'died')) leftOut.push({ id: idc >= 0 ? cell(idc, r) : String(r + 1), group: '', entirely: k.kind === 'died', from: nameOf(y), reason: k.text || '' }); }
    const subj = subjOf(a), org = String(a.org || '').trim().toLowerCase();
    const ids = [...new Set(idc >= 0 ? rows.map(r => cell(idc, r)).filter(Boolean) : [])];
    const tcols = [idc, y].filter(j => j >= 0);
    const plan = {
      title: p.name,
      author: authorOf(p) || undefined, species: ex ? ex.species : org || undefined, latin: latinOf(t, X, ex, org), unit: ex ? ex.unit : subj || undefined,
      housing: housingOf(a, ex, sheet), kept: ex ? ex.kept : undefined,
      measures: [{ key: 'm' + y, name: nameOf(y), unit: unitShort(m[y] && m[y].unit), decimals: decimalsOf(X, t, y) }],
      primary: 'm' + y,
      sizingSentence: sizingLine(p) || undefined,
      sealed: p.plan && p.plan.sealed ? { at: p.plan.sealed.at, fingerprint: p.plan.sealed.sha256, dataEntered: p.plan.sealed.record && p.plan.sealed.record.dataEntered != null ? p.plan.sealed.record.dataEntered : null, plannedN: p.plan.sealed.record && p.plan.sealed.record.answers ? plannedNOf(p.plan.sealed.record.answers) : undefined } : undefined,
    };
    const data = {
      entered: rows.length, ids: ids.length > 2 ? tr('{a} to {b}', { a: ids[0], b: ids[ids.length - 1] }) : ids.join(', '), measuredNoun: tr('values'),
      measured: [nameOf(y)], leftOut,
      software: { tally: root.Stats && root.Stats.VERSION, engine: root.TallyEngine && root.TallyEngine.VERSION },
      runs: root.TallyResult && root.TallyResult.runs ? root.TallyResult.runs(p) : undefined,
      tallysChoice: pickedOf(p, an),
      table: { columns: tcols.map(j => (j === idc ? { name: subj ? cap(subj.one) : ex ? cap(ex.unit.one) : short(j) } : { name: short(j), unit: unitShort(m[j] && m[j].unit), decimals: decimalsOf(X, t, j) })),
        rows: rows.map(r => tcols.map(j => cell(j, r))) },
    };
    const warnings = (Array.isArray(run.warnings) ? run.warnings : []).filter(c => own(SAY().warningWords, c));
    const notes = [...new Set((Array.isArray(run.notes) ? run.notes : []).map(x => x && x.code))].filter(c => own(SAY().noteWords, c));
    withLedger(data, ledgerAccount([{ key: 'm' + y, name: nameOf(y), run }], true));
    return { plan, data, runs: [{ key: 'm' + y, run }], behind: null, warnings, notes, test: { id: tid, control: '' } };
  }
  /* the engine, once per measure: { plan, results, data } for the writer, or { reason } */
  async function compute(t, p, A, Adapter, X) {
    const inp = inputs(t, p, X);
    if (inp.reason) return inp;
    const results = {};
    for (const r of inp.runs) {
      const x = await Adapter.run(A, r.run), pr = x && x.ok && x.primary ? x.primary.result : null;
      /* no report from an engine result that is not there (an empty table, "Infinity to -Infinity"): the Result page's words */
      if (!x || !x.ok || !pr || !pr.ok) {
        const a = (p.plan && p.plan.answers) || {}, s = root.TallyPlan && root.TallyPlan.subj ? root.TallyPlan.subj(a) : { one: tr('unit'), many: tr('units') };
        return { reason: SAY().noResultWords(r.run, x, s, tr, (...v) => root.TALLY_T.trn(...v)) };
      }
      /* nested: what the report counts and draws is what the test counted, the holders' means, the engine's own
         (unitRows), never the rows: the Result page's own step (result.js, "what the figure and the counts show") */
      if (inp.nested) {
        /* an empty value inside a cage: the words of missing values count units, so a larva would be counted as a cage (test: nested-report step 1) */
        if (!inp.plan.nested.gaps && (x.input.missing || []).some(q => q && q.count > 0)) return { reason: nestGapWords(inp.plan.unit.one) };
        /* a test that reads no unit (Student's t-test, one-way ANOVA) was given the holders' means by the hand-over already (handover.js rule 3):
           kept as they are, only when there are as many as the hand-over counted holders */
        /* a test within holders (paired, repeated: each holder under every condition) was given one mean a holder under each condition: n values in every list (job dead-paths, 6 Dec 2026) */
        const FamR = root.TallyResultFamilies || (typeof require === 'function' ? require('./families/registry.js') : null), TR = FamR && FamR.test(r.run.id);
        const inHolder = !!(TR && ['paired', 'repeated'].includes(TR.input.kind));
        const meant = r.run.unit.averaged === true && x.input.groups.every(q => !Array.isArray(q.holders)) && (inHolder ? x.input.groups.every(q => q.values.length === r.run.unit.n)
          : x.input.groups.reduce((s, q) => s + q.values.length, 0) === r.run.unit.n);
        if (!meant) {
          const m = typeof A.unitRows === 'function' && x.input.groups.every(q => Array.isArray(q.holders)) ? x.input.groups.map(q => A.unitRows(q.holders, 'average', [{ values: q.values, how: 'mean' }])) : null;
          if (!m || m.some(q => !q || q.reason)) return { reason: sharedWords() };
          x.input = Object.assign({}, x.input, { groups: x.input.groups.map((q, i) => ({ name: q.name, values: m[i].cols[0] })) });
        }
        /* two factors count each combination of the two (byCell, families/factors.js; job report-routes, 6 Dec 2026) */
        const eng = pr.counts && Array.isArray(pr.counts.byGroup) ? pr.counts.byGroup : pr.counts && Array.isArray(pr.counts.byCell) ? pr.counts.byCell : inHolder && Array.isArray(pr.groups) ? pr.groups.map(q => q.n) : null;
        if (!eng || eng.join() !== x.input.groups.map(q => q.values.length).join()) return { reason: sharedWords() };   /* the engine's count of holders and the report's must agree */
      }
      results[r.key] = x;
    }
    const figs = figSettings(t, p, A, X, inp);
    /* the groups as the user named them (names.js: renamed on the Figures page, or the control as named in the plan): names only, every number as the engine gave it */
    const NM = root.TallyNames || (typeof require === 'function' ? require('./names.js') : null), first = inp.runs.length ? results[inp.runs[0].key] : null;
    if (NM && Number.isInteger(inp.groupCol) && inp.groupCol >= 0 && first && first.input && Array.isArray(first.input.groups)) {
      const map = NM.groupMap(t, inp.groupCol, first.input.groups.map(x => x.name), NM.controlOf(p.plan && p.plan.answers));
      if (map.size) { for (const k of Object.keys(results)) results[k] = NM.relabel(results[k], map); if (inp.behind) inp.behind = NM.relabel(inp.behind, map);  if (inp.test && map.has(inp.test.control)) inp.test = Object.assign({}, inp.test, { control: map.get(inp.test.control) }); }
    }
    /* Time-course / daily growth report facts: clean measure & day names (no "(g)" glued onto days, no "Day 1 was higher..." nonsense),
       subject noun from ID column if unlabelled, and per-day between-group stats synced with the exact figure */
    let timeCourseReport = null;
    /* the chosen analysis alone decides the report: a chart's settings never change it, so no time-course override is built from the figure (B1) */
    /* the two-factor way chosen on the Result page goes to the writer too, for the legend's words (families/factors.js) */
    /* several results: the Result page's own record of each result and the rule across them (several.js), written as it showed them */
    const sev = p.result && p.result.several && Array.isArray(p.result.several.items) ? { several: p.result.several } : null;
    const extraData = Object.assign({}, figs && figs.two ? { twoLook: figs.two } : {}, sev, timeCourseReport ? { timeCourse: timeCourseReport } : {});
    return Object.assign({ plan: inp.plan, data: Object.assign({}, inp.data, extraData), results, behind: inp.behind, warnings: inp.warnings, notes: inp.notes, test: inp.test }, inp.xTitle ? { xTitle: inp.xTitle } : null, figs ? { figs } : null);
  }
  function inferIdNoun(t) {
    if (!t || !Array.isArray(t.cols) || !t.cols.length) return null;
    const raw = String(t.cols[0].name || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (!raw || raw.length > 24 || /^(id|code|row|no|num|number|#|name|sample|column|a)$/i.test(raw)) return null;
    const low = raw.toLowerCase();
    const IRREG = { larva: 'larvae', pupa: 'pupae', mouse: 'mice', rat: 'rats', fly: 'flies', child: 'children', person: 'people', fish: 'fish', sheep: 'sheep', leaf: 'leaves', colony: 'colonies', species: 'species', animal: 'animals', subject: 'subjects', patient: 'patients', plant: 'plants', cell: 'cells', worm: 'worms', bird: 'birds', tree: 'trees', plot: 'plots', vial: 'vials', cage: 'cages', dish: 'dishes', well: 'wells', sample: 'samples' };
    if (IRREG[low]) return { one: low, many: IRREG[low] };
    if (/^[a-z]+$/.test(low)) return { one: low, many: /s$/.test(low) ? low : (/(ch|sh|x|z)$/.test(low) ? low + 'es' : (/[^aeiou]y$/.test(low) ? low.slice(0, -1) + 'ies' : low + 's')) };
    return null;
  }
  function buildTimeCourseReport(t, p, fig, study, inp, results) {
    const tc = study && study.timeCourse;
    if (!tc || !Array.isArray(tc.categories) || tc.categories.length < 3 || !Array.isArray(tc.rows) || !tc.rows.length) return null;
    const S = root.Stats;
    const d0 = fig && Array.isArray(fig.panels) && fig.panels[0] && fig.panels[0].d ? fig.panels[0].d : {};
    const eb = ['ci95', 'sd', 'iqr', 'none'].includes(d0.errorBar) ? d0.errorBar : (tc.errorBar || 'ci95');
    const gCol = d0.splitGroup !== undefined ? d0.splitGroup : tc.groupCol;
    const gChoice = (tc.groupChoices || []).find(c => c.col === gCol);
    const gName = gCol >= 0 ? (gChoice ? gChoice.name : tc.groupName) : '';
    const yName = (typeof (d0.titles || {}).y === 'string' && d0.titles.y.trim())
      ? d0.titles.y.trim().replace(/\s*\([^)]*\)\s*$/, '').trim()
      : (tc.yName || tr('Mass'));
    const yUnit = tc.yUnit || (inp.plan.measures[0] && inp.plan.measures[0].unit) || '';
    const xLabel = (typeof (d0.titles || {}).x === 'string' && d0.titles.x.trim()) ? d0.titles.x.trim() : (tc.xLabel || tr('Timepoint'));
    const categories = tc.categories.map(c => String(c || '').replace(/\s*\([^)]*\)\s*$/, '').trim());
    /* Clean placeholder measure name ("Measurement" / "Day 1") and strip glued "(g)" from day labels in inp/results */
    if (inp.plan && Array.isArray(inp.plan.measures) && inp.plan.measures[0]) {
      const m0 = inp.plan.measures[0];
      const m0Bare = String(m0.name || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
      if (!m0Bare || /^(measurement|value)$/i.test(m0Bare) || m0Bare === categories[0]) m0.name = yName;
      if (!m0.unit && yUnit) m0.unit = yUnit;
    }
    if (inp.plan && (!inp.plan.unit || inp.plan.unit.one === 'unit' || inp.plan.unit.one === 'subject')) {
      const noun = inferIdNoun(t);
      if (noun) inp.plan.unit = noun;
    }
    /* Suppress empty quick-analysis picked-from-list plumbing note ("No test came first for these answers.") */
    if (inp.data && inp.data.tallysChoice && !inp.data.tallysChoice.id && !inp.data.tallysChoice.name) {
      delete inp.data.tallysChoice;
    }
    for (const k of Object.keys(results)) {
      const entry = results[k];
      if (!entry) continue;
      if (entry.input && Array.isArray(entry.input.groups) && entry.input.groups.length === categories.length) {
        entry.input.groups.forEach((g, i) => { g.name = categories[i]; });
      }
      if (Array.isArray(entry.means) && entry.means.length === categories.length) {
        entry.means.forEach((m, i) => { m.name = categories[i]; });
      }
      if (entry.primary && entry.primary.result && Array.isArray(entry.primary.result.groups) && entry.primary.result.groups.length === categories.length) {
        entry.primary.result.groups.forEach((g, i) => { g.name = categories[i]; });
      }
    }
    /* Compute per-day group statistics & Holm-adjusted between-group comparisons using verified Stats */
    const summarise = vals => {
      const n = vals.length;
      if (!n) return { n: 0, mean: NaN, sd: NaN, ciHalf: NaN, ciLo: NaN, ciHi: NaN, median: NaN, q1: NaN, q3: NaN };
      const desc = S && S.describe ? S.describe(vals) : null;
      const mean = desc ? desc.mean : vals.reduce((a, b) => a + b, 0) / n;
      const sd = desc && Number.isFinite(desc.sd) ? desc.sd : 0;
      const median = desc && Number.isFinite(desc.median) ? desc.median : mean;
      const q1 = desc && Number.isFinite(desc.q1) ? desc.q1 : median;
      const q3 = desc && Number.isFinite(desc.q3) ? desc.q3 : median;
      const tc95 = n >= 2 && S && S.tInv ? S.tInv(0.975, n - 1) : 1.96;
      const ciHalf = n >= 2 ? tc95 * sd / Math.sqrt(n) : 0;
      return { n, mean, sd, ciHalf, ciLo: mean - ciHalf, ciHi: mean + ciHalf, median, q1, q3 };
    };
    const byGrp = new Map();
    if (Number.isInteger(gCol) && gCol >= 0) {
      for (const r of tc.rows) {
        const gn = r.g && r.g[gCol] ? String(r.g[gCol]).trim() : '';
        if (!gn) continue;
        if (!byGrp.has(gn)) byGrp.set(gn, []);
        byGrp.get(gn).push(r);
      }
    }
    const entries = [...byGrp.entries()].filter(([, list]) => list.length >= 1).slice(0, 8);
    const grouped = entries.length >= 2;
    const series = (grouped ? entries : [[yName, tc.rows]]).map(([name, list]) => {
      const points = categories.map((_, ci) => {
        const vals = list.map(r => r.vals[ci]).filter(v => typeof v === 'number' && Number.isFinite(v));
        return Object.assign(summarise(vals), { vals });
      });
      return { name, totalRows: list.length, nStart: points[0] ? points[0].n : 0, nEnd: points[points.length - 1] ? points[points.length - 1].n : 0, points };
    });
    const perTime = categories.map((label, ci) => {
      const out = { ci, label, diff: NaN, ciLo: NaN, ciHi: NaN, pRaw: NaN, pAdj: NaN, method: '' };
      if (!grouped || !S) return out;
      if (series.length === 2 && S.welch) {
        const a = series[0].points[ci].vals, b = series[1].points[ci].vals;
        if (a.length >= 2 && b.length >= 2) {
          const w = S.welch(a, b);
          if (w && w.ok) { out.diff = w.diff; out.ciLo = w.ci ? w.ci[0] : NaN; out.ciHi = w.ci ? w.ci[1] : NaN; out.pRaw = w.p; out.method = 'welch'; }
        }
      } else if (series.length >= 3 && S.welchAnova) {
        const gs = series.map(s => s.points[ci].vals).filter(v => v.length >= 2);
        if (gs.length >= 2) {
          const w = S.welchAnova(gs);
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
    const activeRows = tc.rows.length;
    const completeRows = tc.rows.filter(r => r.vals.every(v => typeof v === 'number' && Number.isFinite(v))).length;
    return {
      yName, yUnit, xLabel, categories, errorBar: eb,
      activeRows, completeRows, missingRows: Math.max(0, activeRows - completeRows),
      grouped, groupName: gName,
      series: series.map(s => ({ name: s.name, totalRows: s.totalRows, nStart: s.nStart, nEnd: s.nEnd, points: s.points.map(q => ({ n: q.n, mean: q.mean, sd: q.sd, ciHalf: q.ciHalf, ciLo: q.ciLo, ciHi: q.ciHi, median: q.median, q1: q.q1, q3: q.q3 })) })),
      perTime,
    };
  }
  /* what the person set for the figure, kept with the project (p.figures; project.js): the Result page's layout (with the rows it needs)
     and the Figures page's record with its study. null when nothing was set, so a project without settings reports as before. */
  function figSettings(t, p, A, X, inp) {
    const sheetRec = t && t.meta && t.meta.labels && t.meta.labels.sheet ? t.meta.labels.sheet : null;
    const hasRichPlot = !!(sheetRec && (sheetRec.timeCourse || sheetRec.relate));
    const f = p && p.figures && typeof p.figures === 'object' ? p.figures : null;
    if (!f && !hasRichPlot) return null;
    const out = {}, a = (p.plan && p.plan.answers) || {};
    const FL = root.TallyFigureLayouts || (typeof require === 'function' ? require('./figure-layouts.js') : null), H = root.TallyHandover || (typeof require === 'function' ? require('./handover.js') : null);
    if (f && f.layout && f.layout !== 'group' && FL && H && FL.valid(f.layout) && inp.plan.measures.length === 1) {
      try { const res = FL.resolve({ t, X, H, labels: H.forSheet(t.meta), order: Array.isArray(a.groups) ? a.groups : [], named: a.measure }); if (res) { out.layout = f.layout; out.res = res; } } catch { /* the test's own figure */ }
    }
    const FP = root.TallyFigurePage, savedPg = f && f.edited === true ? f.page : null;   /* a record the page only showed is not an edit */
    if (FP && FP.study && FP.study.forProject && FP.model && (savedPg || hasRichPlot)) {
      try {
        const study = FP.study.forProject(p, t, A);
        /* the record is used only while every measure it draws is still in the sheet (as the Figures page does) */
        if (study && study.ok !== false && Array.isArray(study.measures)) {
          const validSaved = savedPg && Array.isArray(savedPg.figures) && savedPg.figures[savedPg.current]
            && savedPg.figures.every(g => g && Array.isArray(g.panels) && g.panels.every(q => q && study.measures.some(m => m.id === q.measure)));
          const pg = validSaved ? savedPg : (hasRichPlot ? FP.model.start(study) : null);
          if (pg && Array.isArray(pg.figures) && pg.figures[pg.current]) {
            out.page = { fig: JSON.parse(JSON.stringify(pg.figures[pg.current])), others: pg.figures.filter((g, i) => i !== pg.current).map(g => JSON.parse(JSON.stringify(g))), all: pg.figures.map(g => JSON.parse(JSON.stringify(g))), study };
          }
        }
      } catch { /* the report's own figure */ }
    }
    /* two factors: the way chosen on the Result page (families/factors.js looks; job figure-words, 6 Dec 2026) */
    if (f && (f.twoLayout === 'panels' || f.twoLayout === 'lines')) out.two = f.twoLayout;
    return out.layout || out.page || out.two ? out : null;
  }

  /* the link #example=silkworm-diets&page=report|si: fixed lists only */
  const LINK_EXAMPLES = { 'silkworm-diets': 'silkdiets' };
  const LINK_PAGES = { report: ['report', false], si: ['si', false], 'report-a4': ['report', true], 'si-a4': ['si', true] };
  function fromLink() {
    let q;
    try { q = new URLSearchParams(String(root.location && root.location.hash || '').slice(1)); } catch { return; }
    const ex = Object.prototype.hasOwnProperty.call(LINK_EXAMPLES, q.get('example')) ? LINK_EXAMPLES[q.get('example')] : null;
    const page = Object.prototype.hasOwnProperty.call(LINK_PAGES, q.get('page')) ? LINK_PAGES[q.get('page')] : null;
    if (!ex || !page || !root.TallyProjects || !root.TallyShell) return;
    const P = root.TallyProjects;
    let p = P.load().projects.find(x => x.example === ex);
    if (!p) { p = P.addProject(tr('Silkworm diets'), null); p.example = ex; P.save(); }
    state.pendingTab = page[0]; state.pendingA4 = page[1];
    root.TallyShell.openProject(p.id, 'report');
  }
  if (root.document) root.document.addEventListener('DOMContentLoaded', fromLink);

  /* the sample-size sentence of the plan, shown before data where the report cannot be written yet (once: a written report states it in item 2b) */
  const sizingLine = p => (root.TallyArrive && root.TallyArrive.sizing ? root.TallyArrive.sizing(p && p.plan && p.plan.answers) : '');
  const reasonView = (d, p) => { const s = sizingLine(p); return s ? [el('p', { class: 'qerr', text: d.reason }), el('p', { class: 'rp-sizing', text: s })] : [el('p', { class: 'qerr', text: d.reason })]; };
  root.TallyReport = { render, sizingLine, word: project => word({ project, A: root.TallyApp }, null), inputs, compute, leftReason, figure1, figureS1, wordBlocks, copyText, raster };
  root.TallyReport.numbering = numbering; root.TallyReport.laid = laid;   /* Part B numbering, for tests */
  if (typeof module === 'object' && module.exports) module.exports = root.TallyReport;
})(typeof globalThis !== 'undefined' ? globalThis : this);
