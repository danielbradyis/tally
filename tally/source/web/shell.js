/* Tally new-look shell (Oscail Office): Home first, then a project's pages (Plan, Datasheet, Result) beside the left
   project list, as in the design pictures released on 22 November 2026 (home H2, plan P2, sheet M1, analyse A2).
   The older views (start, Analyse wizard, Learn) stay in the page: Learn is reached from Help.
   A project's datasheet is kept in its record (project.js) as CSV text plus the column details and marks.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const A = root.TallyApp, D = root.TallyData, P = root.TallyProjects, { tr } = root.TALLY_T;
  const $ = id => document.getElementById(id);
  let view = 'home', figures = null;

  /* Projects: the untouched empty project of the clean launch is not kept (P.draft, project.js) */
  function home() { settle(); if (P.draft && P.project() && P.draft.held(P.project().id)) P.draft.drop(); if (root.TallyDash) root.TallyDash.show(null); P.open(null); A.show('home'); }
  function go(v) {
    A.show(v);
  }
  /* Reset local data: the projects kept in this browser and what belongs to them, by exact name (internal names, never
     renamed); a prefix only where a name is per project. Kept: the old projects' recovery copy (tally.projects.v1-backup,
     project.js), the unsaved-table copy (tally.recovery), settings and the user's own lists and looks. */
  const RESET_KEYS = ['tally.projects', 'tally.dashboard', 'tally.today'];
  const RESET_PREFIXES = ['tally.questions.v1.p.', 'tally.panel.v1.p.', 'tally.quick.v1.labels.'];
  const resetKey = k => RESET_KEYS.includes(k) || RESET_PREFIXES.some(x => k.startsWith(x));
  /* one-time note kept for this tab only (the session store), written only by resetLocalData after Delete: the page it loads again
     removes the names once more, before anything reads them, and clears the note. An address or link cannot set it. */
  const RESET_MARK = 'tally.reset.again';
  function removeResetKeys() {
    try {
      const rm = [];
      for (let i = 0; i < root.localStorage.length; i++) { const k = root.localStorage.key(i); if (k && resetKey(k)) rm.push(k); }
      for (const k of rm) root.localStorage.removeItem(k);
    } catch { /* storage blocked: nothing kept to delete */ }
  }
  /* the page loaded again by Reset local data: the names go once more */
  try { if (root.sessionStorage.getItem(RESET_MARK) === '1') { root.sessionStorage.removeItem(RESET_MARK); removeResetKeys(); } } catch { /* no storage */ }
  /* unsaved changes first, then one question naming what goes; No, or no way to ask, deletes nothing. Then the page
     loads again, so nothing held in memory (project.js, dashboard.js) writes the old state back. */
  /* the question in the page's own window, the same in the browser and the desktop app: Cancel has the focus, and Esc
     or closing the window is Cancel. true only after Delete; false when no window can be shown. */
  function askReset() {
    return new Promise(done => {
      const U = root.UI; if (!U || !U.el || !document.body) { done(false); return; }
      const { el } = U, title = tr('Reset local data');
      let yes = false;
      const no = U.button(tr('Cancel'), () => d.close(), 'btn primary');
      const d = el('dialog', { class: 'dlg', 'aria-label': title, 'data-reset-ask': '' }, el('h2', { text: title }),
        el('p', { text: tr('Delete every project kept in Tally on this computer, with its answers and the Projects dashboard? Files saved on disk stay as they are.') }),
        el('div', { class: 'btns end' }, no, U.button(tr('Delete all projects'), () => { yes = true; d.close(); }, 'btn')));
      d.addEventListener('close', () => { d.remove(); done(yes); });
      document.body.append(d); keepTab(d); d.showModal(); no.focus();
    });
  }
  /* Tab and Shift+Tab go round the window's own buttons and never leave it for the page behind */
  function keepTab(d) {
    d.addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      const all = [...d.querySelectorAll('button, [href], input, select, textarea')].filter(x => !x.disabled && x.offsetParent !== null);
      if (!all.length) return;
      const first = all[0], last = all[all.length - 1], at = document.activeElement;
      if (e.shiftKey ? at === first || !d.contains(at) : at === last || !d.contains(at)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    });
  }
  async function resetLocalData() {
    if (!(await A.confirmDiscard())) return;
    if ((await askReset()) !== true) return;
    clearTimeout(timer);
    try {
      /* until the page has gone, nothing held in memory (the question engine's record, a project) writes a reset name back */
      const put = root.Storage.prototype.setItem, ls = root.localStorage;
      root.Storage.prototype.setItem = function (k, v) { if (this === ls && resetKey(String(k))) return; return put.call(this, k, v); };
    } catch { /* storage blocked */ }
    removeResetKeys();
    A.discardChanges();
    /* the browser can lose a removal made just before a reload (1 in 150 under load, tests/dashboard-page.test.mjs) */
    try { root.sessionStorage.setItem(RESET_MARK, '1'); } catch { /* the reload alone */ }
    root.location.reload();
  }
  function launchModal(lastReal) {
    const U = root.UI; if (!U || !document.body) return null;
    const { el } = U;
    let d = null;
    const logo = root.document && root.document.querySelector('#brand .logo');
    const mark = el('span', { class: 'launch-mark', 'aria-hidden': 'true' });
    if (logo) mark.append(...[...logo.childNodes].map(n => n.cloneNode(true)));
    const resumeCard = lastReal ? el('button', { type: 'button', class: 'startcard resume-card', 'data-launch': 'resume', onclick: () => {
      if (d) d.close();
      openProject(lastReal.id, 'data');
    } },
      el('b', { text: tr('Continue last project: {name}', { name: lastReal.name }) })) : null;
    const body = el('div', { class: 'starts', 'data-launch-modal': '' },
      el('button', { type: 'button', class: 'startcard primary', 'data-launch': 'plan', onclick: () => {
        if (d) d.close();
        let p = P.project();
        if (!p || !(P.isBlankProject && P.isBlankProject(p))) { p = P.addProject(tr('New experiment'), null); openProject(p.id, 'plan'); }
        else { p.mode = 'plan'; p.name = tr('New experiment'); p.title = p.name; P.save(); go('plan'); }
      } },
        el('b', { text: tr('Plan an experiment') })),
      el('button', { type: 'button', class: 'startcard', 'data-launch': 'new', onclick: () => {
        if (d) d.close();
        let p = P.project();
        if (!p || !(P.isBlankProject && P.isBlankProject(p))) { p = P.addProject(tr('Quick analysis'), null, true); p.mode = 'quick'; openProject(p.id, 'data'); }
        else { p.mode = 'quick'; p.name = tr('Quick analysis'); p.title = p.name; P.save(); renderRail(); }
        if (root.Grid && root.Grid.focus) root.Grid.focus();
      } },
        el('b', { text: tr('Quick analysis (paste data)') })),
      root.__TAURI_INTERNALS__ && typeof P.openFile === 'function' ? el('button', { type: 'button', class: 'startcard', 'data-launch': 'open-project', onclick: async () => {
        if (d) d.close();
        const r = await P.openFile();
        if (r && r.ok) openProject(r.id);
        else if (r && r.why !== 'cancel' && A && A.say) A.say(r.message || tr('Tally could not open this project. Try again, or choose another file.'), 'error');
      } },
        el('b', { text: tr('Open Tally project (.tally)') })) : null,
      el('button', { type: 'button', class: 'startcard', 'data-launch': 'open', onclick: () => { if (d) d.close(); A.openFile(); } },
        el('b', { text: root.__TAURI_INTERNALS__ ? tr('Open spreadsheet (Excel, CSV, TSV)') : tr('Open project or spreadsheet (Excel, CSV, TSV)') })),
      root.TallyTrialData ? el('button', { type: 'button', class: 'startcard', 'data-launch': 'trial', onclick: () => { if (d) d.close(); root.TallyTrialData.open(); } },
        el('b', { text: tr('Try a sample dataset') })) : null,
      resumeCard);
    const foot = el('div', { class: 'launch-foot' },
      U.button(tr('Close'), () => d.close(), 'btn'));
    const was = document.activeElement;
    const title = tr('Start with Tally');
    d = el('dialog', { class: 'dlg launch-dlg', 'aria-label': title, 'data-launch-dialog': '' },
      el('div', { class: 'launch-head' }, mark, el('h2', { text: title })),
      body, foot);
    d.addEventListener('mousedown', e => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    });
    document.body.classList.add('launch-open');
    d.addEventListener('close', () => { document.body.classList.remove('launch-open'); d.remove(); });
    document.body.append(d); keepTab(d); d.showModal();
    /* focus back where it was, else on the sheet, whichever way the window closes (Esc, Close, a card) */
    d.addEventListener('close', () => { const f = document.activeElement; if (f && f !== document.body && document.contains(f)) return;
      if (was && was !== document.body && document.contains(was) && was.focus) was.focus(); else if (root.Grid && root.Grid.focus) root.Grid.focus(); });
    return d;
  }
  function help(e) {
    const b = e && e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget.getBoundingClientRect() : null;
    const x = b ? b.left : (e ? e.clientX : 80), y = b ? b.bottom + 2 : (e ? e.clientY : 44);
    A.menu(x, y, [
      ...(root.TallyHelpExtra ? root.TallyHelpExtra.items() : []),
      [tr('Learn statistics'), () => go('learn')],
      [A.theme() === 'dark' ? tr('Day') : tr('Night'), A.toggleTheme],
      [tr('Shortcuts and tips'), A.shortcuts],
      [tr('Reset local data\u2026'), resetLocalData],
      [tr('About Tally'), A.about]]);
  }

  /* a project's datasheet as a table for the grid: its own CSV, else its example, else an empty sheet. A stored
     datasheet that cannot be read is never replaced: the user is told why, and while that project is open no save
     writes over it (unread holds its id) */
  const unread = new Set();
  function tableOf(p) {
    let t = null;
    unread.delete(p.id);
    if (p.sheet && p.sheet.csv) {
      try { t = D.tableFromText(p.sheet.csv, p.name, { header: true }); }   /* stored by keep(): its first line is always the header */
      catch (e) {
        t = null; unread.add(p.id);
        A.say(tr('The datasheet could not be read: {why} It is kept unchanged, and changes made now are not saved.', { why: e && e.plain ? e.message : tr('Tally could not read it as a table.') }), 'error');
      }
    }
    if (!t && p.example) t = D.example(p.example);
    if (!t) t = { name: p.name, rows: 20, cols: Array.from({ length: 4 }, (_, j) => ({ name: tr('Column {n}', { n: j + 1 }), cells: new Array(20).fill('') })) };
    t.name = p.name;
    if (p.sheet && p.sheet.source) t.source = p.sheet.source;
    if (p.sheet && p.sheet.meta && root.TallySheet) root.TallySheet.applyMeta(t, p.sheet.meta);
    else if (p.example && root.TallySheet) root.TallySheet.exampleMeta(t, p.example, p.rawExample ? { modern: true } : null);
    return t;
  }
  function openProject(id, page) {
    settle();   /* an edit still waiting for its save is written to its own project before another opens */
    const p = P.open(id); if (!p) return;
    const t = tableOf(p);
    A.projectTable(t);
    if (!p.sheet) { keep(p, t); P.save(); }
    A.show(page || (p.plan.sealed ? 'data' : 'plan'));
  }
  /* every edit of the datasheet goes into the project's record (a short pause first). The result made from the old
     data goes at once, never in the delayed save: a save that fires late must not clear a result made after the edit
     (polish-2, 28 Nov 2026; under load the save fired after a later run had finished and wiped its result) */
  let timer = 0;
  function tableChanged() {
    const p = P.project(); if (!p) return;
    if (P.draft && P.draft.held(p.id)) P.draft.keep();   /* an edit: the launch's empty project is kept from now on */
    /* only a title or a group's name changed (names.js contentKey): the result stands, its words follow the sheet;
       any change to a value, a role, a unit or a mark clears it, as before (review of connected-labels, 1 Dec 2026) */
    const N = root.TallyNames, t0 = A.table && A.table();
    const same = !!(p.result && p.result.ok && N && t0 && typeof p.result.sheetKey === 'string' && p.result.sheetKey && p.result.sheetKey === N.contentKey(t0) && N.retitle(p.result, t0));
    if (!same) {
      if (p.result && !(p.runs && p.runs.length) && root.TallyResult && root.TallyResult.runs) p.runs = root.TallyResult.runs(p);
      p.result = null;
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = 0;
      /* never the table of another project: a switch settles the edit first (settle), so a project that is no longer open has nothing left to save */
      const t = A.table(); if (!t || unread.has(p.id) || !P.project() || P.project().id !== p.id) return;
      keep(p, t);
      P.save(); renderRail();
    }, 400);
    if (root.TallyQuick) root.TallyQuick.changed();   /* the live pane runs its test again (quick.js) */
  }
  /* the datasheet into the project's record now, not after the pause (the file list's Save, item 7) */
  /* the edit waiting for its save is written now, to the project that was edited (project integrity audit, 16 Dec 2026: an edit followed within 0.4 s by opening another project was lost, and the first project's sheet was replaced by the second's) */
  function settle() { if (timer) flush(); }
  function flush() { const p = P.project(), t = A.table && A.table(); if (!p || !t || unread.has(p.id)) return; clearTimeout(timer); timer = 0; keep(p, t); P.save(); }
  function keep(p, t) {
    if (unread.has(p.id)) return;
    p.sheet = Object.assign(p.sheet || {}, { csv: D.tableToText(t, ',', { safe: false }), meta: root.TallySheet ? root.TallySheet.metaOf(t) : null, complete: root.TallySheet ? root.TallySheet.complete(t) : false, ...(t.source ? { source: t.source } : {}) });
  }
  /* ---- Figures: the open project's own data (figure-page/study.js). The example study (figure-page/silkworm.js) is
     drawn only while the example project's datasheet is still the example's own, cell for cell. What each figure was
     set to is kept with the project (p.figures.page, saved at each change; project.js), not in memory only. ---- */
  let figTurn = 0;
  function clearFigures() {
    figTurn++;
    if (figures) { figures.page.unmount(); figures = null; }
  }
  function leaveFigures() {
    figTurn++;
    if (!figures) return;
    /* what the page shows is kept with the project even when nothing was changed (its record is read again at the next visit); the report uses it only after an edit (p.figures.edited) */
    if (figures.page.state) { const q = P.load().projects.find(x => x.id === figures.pid); if (q) q.figures = Object.assign({}, q.figures, { page: figures.page.state }); }
    figures.page.unmount(); figures = null;
  }
  function exampleStudy(p, t) {
    if (!p.example || p.example !== 'silkdiets' || !root.TALLY_SILKWORM || !root.TallySheet) return null;
    let e = null;
    try { e = D.example(p.example); if (e) root.TallySheet.exampleMeta(e, p.example); } catch { e = null; }
    return e && D.tableToText(e, ',', { safe: false }) === D.tableToText(t, ',', { safe: false }) ? root.TALLY_SILKWORM : null;
  }
  function ownStudy(p, t, engine) {
    /* the same study as the report draws (study.js forProject): its labels from the one source (names.js) */
    return root.TallyFigurePage.study.forProject(p, t, engine);
  }
  function showFigures() {
    /* drawn again on the same project (a title or name typed on the page went to the sheet): the open tab and the undo
       steps go on (job figure-edit, fault 6) */
    const carry = figures && P.project() && figures.pid === P.project().id && figures.page.carry ? figures.page.carry() : null;
    leaveFigures();
    const p = P.project(), t = A.table(), turn = figTurn;
    if (!p || !t) return;
    /* Descriptives (descriptives.js): its six figures, SVG and PNG */
    if (root.TallyDescriptives && root.TallyDescriptives.active(p)) { root.TallyDescriptives.figuresPage($('figures'), { project: p, go }); return; }
    if (root.TallySheetChecks && root.TallySheetChecks.active(p)) { root.TallySheetChecks.figuresPage($('figures'), { project: p, go }); return; }
    if (!root.TallyFigures.make.preset && root.TALLY_FIGURE_PRESET) root.TallyFigures.make.preset = root.TALLY_FIGURE_PRESET;
    /* titles and group names typed on the Figures page go back to the sheet (names.js), and the page is drawn again from it */
    /* a title is the sheet's own: changed as if typed in the title row (the result is run again, as after any change to the sheet);
       a group's name is kept beside its values, no value changes, so the result stands and the sheet's record is saved */
    const N = root.TallyNames, redraw = () => { if (P.project() === p && view === 'figures') showFigures(); };
    const names = N ? {
      title: (col, text) => { if (A.table() === t && N.setTitle(t, col, text)) { if (A.changed) A.changed(); redraw(); } },
      group: (col, value, text) => { if (A.table() === t && N.setGroup(t, col, value, text)) {
        /* the sheet shows the name beside the value: its column is widened to fit, unless the user set its width */
        const m = t.meta && t.meta.cols && t.meta.cols[col]; if (root.Grid && root.Grid.fit && m && m.width === undefined) { try { root.Grid.fit(col); } catch { /* the sheet is not on view */ } }
        keep(p, t); P.save(); redraw(); } },
    } : null;
    const explore = {
      changeSplit(pm, col) {
        if (!root.TallyIdentify || !root.TallyIdentify.openFigureOnly || !pm) return;
        root.TallyIdentify.openFigureOnly({
          mode: col >= 0 ? 'groups' : 'single',
          cols: pm.cols.slice(),
          group: col >= 0 ? col : -1,
          paired: false,
        });
      },
      openLabels(col) {
        go('data');
        if (root.TallyLabels && A.table()) {
          if (root.TallyLabels.start) root.TallyLabels.start(Number.isInteger(col) ? col : 0);
          if (root.Grid && root.Grid.render) root.Grid.render(true);
          renderRail();
        }
      },
      openGuide() {
        go('data');
        if (root.TallyQuick && root.TallyQuick.guide) root.TallyQuick.guide(true);
      },
      runTest(item, studyObj) {
        if (!item) return;
        if (item.id === 'desc:summary') {
          if (root.TallyIdentify && root.TallyIdentify.openSummary) root.TallyIdentify.openSummary();
          else if (root.TallyQuick && root.TallyQuick.pick) root.TallyQuick.pick('desc:summary');
          return;
        }
        const pm = (studyObj && studyObj.plotMeta) || {};
        const runNow = async (shared, holderCol) => {
          const curT = A.table(), curP = P.project();
          if (curT && root.TallySheet) {
            root.TallySheet.ensure(curT);
            curT.meta.labels = curT.meta.labels || { sheet: {}, cols: [] };
            curT.meta.labels.sheet = Object.assign({}, curT.meta.labels.sheet);
            delete curT.meta.labels.sheet.plotSpec;
            if (typeof shared === 'boolean') curT.meta.labels.sheet.together = shared;
            if (shared === true && Number.isInteger(holderCol) && holderCol >= 0) {
              while (curT.meta.labels.cols.length <= holderCol) curT.meta.labels.cols.push({ role: 'none' });
              curT.meta.labels.cols[holderCol] = Object.assign({}, curT.meta.labels.cols[holderCol], { role: 'holder' });
            }
          }
          if (curP && curP.plan && curP.plan.answers) {
            if (typeof shared === 'boolean') curP.plan.answers.share = shared ? 'yes' : 'no';
            if (!(curP.plan && curP.plan.sealed)) curP.plan.answers.exploratory = true;
            curP.figures = { page: null, edited: false };
            P.save();
          }
          if (shared === true && !(Number.isInteger(holderCol) && holderCol >= 0)) {
            go('data');
            if (root.TallyQuick && root.TallyQuick.guide) root.TallyQuick.guide(true);
            return;
          }
          if (root.TallyQuick && root.TallyQuick.pick) {
            const runCfg = Object.assign({}, item.cfg, shared === true && Number.isInteger(holderCol) && holderCol >= 0 ? { holder: holderCol } : { holder: -1 });
            await root.TallyQuick.pick(item.id, runCfg);
            go('result');
          }
        };
        if (pm.togetherKnown || !A.dialog || !root.UI) {
          runNow(undefined, -1);
          return;
        }
        const U = root.UI, holders = Array.isArray(pm.holderChoices) ? pm.holderChoices : [];
        let choice = null, chosenHolder = holders.length ? holders[0].col : -1, dlgRef = null;
        const holderSel = holders.length
          ? U.el('select', { class: 'box', style: { marginTop: '6px', width: '100%' }, onchange: e => { chosenHolder = Number(e.target.value); } },
              ...holders.map(c => U.el('option', { value: String(c.col), text: c.name })))
          : null;
        const holderWrap = U.el('div', { style: { display: 'none', margin: '6px 0 2px 22px', fontSize: '0.88rem', color: '#475569' } },
          holderSel
            ? [U.el('div', { text: tr('Which column names the container or cluster?') }), holderSel]
            : U.el('div', { text: tr('No container column was detected on this sheet. Clicking Continue will open the guided walkthrough so you can label or enter it safely.') }));
        const runBtn = U.button(tr('Run exploratory test'), () => { if (dlgRef) dlgRef.close(); runNow(choice === 'shared', choice === 'shared' ? chosenHolder : -1); }, 'btn primary');
        runBtn.disabled = true;
        const pickOpt = val => {
          choice = val;
          runBtn.disabled = false;
          holderWrap.style.display = val === 'shared' ? 'block' : 'none';
          runBtn.textContent = val === 'shared' && !holderSel ? tr('Open walkthrough') : tr('Run exploratory test');
        };
        const mkRad = (val, text) => U.el('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', margin: '6px 0', cursor: 'pointer' } },
          U.el('input', { type: 'radio', name: 'exp-share', value: val, onchange: () => pickOpt(val) }),
          U.el('span', { text }));
        const body = U.el('div', {},
          U.el('p', { style: { margin: '0 0 10px', padding: '7px 10px', background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: '6px', fontSize: '0.86rem', color: '#92400e' }, text: tr('Data exploration: because this test was picked after looking at the figure, Tally treats it as exploratory rather than pre-planned.') }),
          U.el('p', { style: { margin: '0 0 6px', fontWeight: '600' }, text: tr('Before computing P values, did any individuals share a container, cage, plot, or batch?') }),
          mkRad('alone', tr('No, each row is an independent observation')),
          mkRad('shared', tr('Yes, some shared a container or cluster')),
          holderWrap);
        dlgRef = A.dialog(tr('Run {t} (exploratory)', { t: item.name }), body,
          U.el('div', { class: 'btns end' },
            U.button(tr('Cancel'), () => dlgRef && dlgRef.close(), 'btn'),
            U.button(tr('Full walkthrough'), () => { if (dlgRef) dlgRef.close(); explore.openGuide(); }, 'btn'),
            runBtn));
      },
    };
    const mount = study => {
      if (turn === figTurn && view === 'figures') {
        figures = { pid: p.id, page: root.TallyFigurePage.mount($('figures'), { study, names: study && study.own ? names : null, explore: study && study.own ? explore : null, state: p.figures && p.figures.page, carry, onChange: st => { if (P.project() === p) { p.figures = Object.assign({}, p.figures, { page: st, edited: true }); if (root.TallyQuick && root.TallyQuick.syncActiveFigures) root.TallyQuick.syncActiveFigures(p); P.save(); } } }) };
        renderRail();
      }
    };
    const example = exampleStudy(p, t);
    if (example) return mount(example);
    /* the unit means of rows that share a unit are the engine's own, so the engine is waited for */
    const ready = root.TallyEngine && root.TallyEngine.ready ? Promise.resolve(root.TallyEngine.ready) : Promise.resolve(null);
    ready.then(eng => mount(ownStudy(p, t, eng)), () => mount(ownStudy(p, t, null)));
  }

  /* the plan's questions (qflow.js) are part of Plan in the list */
  const SB_KEY = 'tally.sidebar.collapsed';
  try { if (root.localStorage.getItem(SB_KEY) === '1' && document.body) document.body.classList.add('sb-collapsed'); } catch { /* ignore */ }
  function toggleSidebar() {
    if (!document.body) return;
    const on = document.body.classList.toggle('sb-collapsed');
    try { root.localStorage.setItem(SB_KEY, on ? '1' : '0'); } catch { /* ignore */ }
    renderRail();
    root.dispatchEvent(new Event('resize'));
  }
  function renderRail() {
    if (!P.project()) return;
    const v = view === 'questions' ? 'plan' : view;
    P.rail($('rail'), v, go, home, help);
    if (P.sidebar) P.sidebar($('sidebar'), v, go, openProject);
  }

  function shown(v) {
    view = v;
    document.querySelectorAll('.menu, .popmenu, .lmenu, .lpop').forEach(m => m.remove());
    if (['plan', 'questions', 'data', 'result', 'figures', 'report', 'learn'].includes(v)) {
      if (!P.project()) { /* a table opened from a file: a project of its own, so the pages have a home */
        const t = A.table(), p = P.addProject(t ? t.name : tr('New project'), null);
        P.open(p.id); p.sheet = { csv: t ? D.tableToText(t, ',', { safe: false }) : '' }; P.save();
      }
      renderRail();
    }
    if (v === 'home' && root.TallyHome) root.TallyHome.render($('home'), { openProject, A });
    if (v === 'questions' && root.TallyQuestions) root.TallyQuestions.sync();
    if (v === 'plan' && root.TallyPlan) root.TallyPlan.render($('plan'), { project: P.project(), A, go, save: () => { P.save(); renderRail(); } });
    // Figures (figure-page/, round 20): the open project's own datasheet, read again each time the page is shown
    if (figures && v !== 'figures') leaveFigures();
    if (v === 'figures' && root.TallyFigurePage) showFigures();
    if (v === 'report' && root.TallyReport) root.TallyReport.render($('report'), { project: P.project(), A, go });
    if (v === 'result' && root.TallyResult) {
      root.TallyResult.render($('result'), { project: P.project(), A, go, save: () => { P.save(); renderRail(); } });
      if (root.TallyQuick && root.TallyQuick.enhanceResult) root.TallyQuick.enhanceResult($('result'), P.project(), A.table(), go);
    }
    if (root.TallyQuestions && root.TallyQuestions.bandScreen) root.TallyQuestions.bandScreen(v);   // the trial's comment band follows the screen
    if (root.TallySendBack && root.TallySendBack.trackScreen) root.TallySendBack.trackScreen(v);
  }

  /* another tab changed the open project (project.js): its page is drawn again from the stored record */
  function reopen() { const p = P.project(); if (p && ['plan', 'questions', 'data', 'result', 'figures', 'report'].includes(view)) openProject(p.id, view); else renderRail(); }
  root.TallyShell = { shown, tableChanged, flush, openProject, renderRail, toggleSidebar, clearFigures, home, go, reopen, pending: () => !!timer, launchModal, resetLocalData, leave: () => { settle(); P.open(null); } };
  if (root.TALLY_START_DASHBOARD === true) {
    A.show('home');
  } else {
    /* Clean up any blank untouched projects from earlier visits; open on a clean empty draft behind Start with Tally so the last dataset never peeks out behind the launch modal */
    if (P.pruneEmpty) P.pruneEmpty();
    const existing = P.load().projects;
    const realSaved = existing.filter(q => !(P.isBlankProject && P.isBlankProject(q)));
    const lastReal = realSaved.length ? realSaved[realSaved.length - 1] : null;
    const hasHash = !!String(root.location && root.location.hash || '').trim();
    const p = hasHash && existing.length ? existing[existing.length - 1] : P.addProject(tr('Quick analysis'), null, true);
    if (!hasHash) p.mode = 'quick';
    openProject(p.id, 'data');
    if (!hasHash) {
      /* anything the person does outside the Start window: the next save keeps the draft project */
      const arm = e => { if (e.target && e.target.closest && e.target.closest('[data-launch-dialog]')) return; if (P.draft) P.draft.arm(); removeEventListener('pointerdown', arm, true); removeEventListener('keydown', arm, true); };
      addEventListener('pointerdown', arm, true); addEventListener('keydown', arm, true);
      launchModal(lastReal);
    }
  }
  if (document.body) document.body.classList.remove('boot-hide');
})(typeof globalThis !== 'undefined' ? globalThis : this);
