/* Tally shell (Oscail Office): the start screen, the Data, Analyse and Learn views, Day and Night, opening
   and saving tables, exporting figures, recovery of unsaved work, and the desktop bridge. The same page runs
   in a plain browser; the bridge (src-tauri/src/lib.rs) is used only when inTauri is true.
   Stored on this computer (internal names, never change): localStorage "tally.prefs" (theme, recent files)
   and "tally.recovery" (the last unsaved table, at most about 4 MB).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const S = root.Stats, C = root.Charts, D = root.TallyData, U = root.UI, { el } = U;
  const inTauri = !!(root.__TAURI_INTERNALS__ && root.__TAURI_INTERNALS__.invoke);
  const invoke = (cmd, args, opts) => root.__TAURI_INTERNALS__.invoke(cmd, args, opts);
  const LESSONS = root.TALLY_LESSONS;
  const $ = id => document.getElementById(id);
  /* shown words go through Tally's tr() (i18n.js); the lines written before it are moved as they are touched */
  const tr = (x, v) => (root.TALLY_T ? root.TALLY_T.tr(x, v) : x);
  const trn = (n, one, other, v) => (root.TALLY_T ? root.TALLY_T.trn(n, one, other, v) : n === 1 ? one : other);

  const state = { table: null, path: null, saveBack: false, dirty: false, view: 'start' };
  /* stored values are checked before use: a damaged or edited entry is dropped, never trusted */
  const prefs = (() => {
    const p = { theme: 'light', recent: [] };
    try {
      const s = JSON.parse(localStorage.getItem('tally.prefs') || '{}');
      if (s && typeof s === 'object') {
        if (s.theme === 'dark') p.theme = 'dark';
        if (Array.isArray(s.recent)) p.recent = s.recent.slice(0, 8).filter(r => r && typeof r.path === 'string' && typeof r.name === 'string' && r.path && r.path.length <= 4096 && r.name.length <= 260);
      }
    } catch { /* unreadable: start with the defaults */ }
    return p;
  })();
  const readRecovery = () => {
    try {
      const r = JSON.parse(localStorage.getItem('tally.recovery') || 'null');
      /* the time must be a real one, not in the future; the stored path is never used (restoreRecovery) */
      return r && typeof r === 'object' && typeof r.name === 'string' && r.name.length <= 260 && typeof r.csv === 'string' && Number.isFinite(r.at) && r.at > 0 && r.at <= Date.now() + 864e5 ? r : null;
    } catch { return null; }
  };
  const savePrefs = () => { try { localStorage.setItem('tally.prefs', JSON.stringify(prefs)); } catch { /* private window: settings last this session */ } };

  /* ---------- messages and menus ---------- */
  let msgTimer = 0;
  function say(text, kind = 'info') {
    const m = $('msg');
    m.className = 'msg-' + kind; m.textContent = text; m.hidden = false;
    m.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    clearTimeout(msgTimer);
    if (kind !== 'error') msgTimer = setTimeout(() => { m.hidden = true; }, kind === 'warn' ? 8000 : 5000);
  }
  $('msg').addEventListener('click', () => { $('msg').hidden = true; });
  /* A pop-up menu. Opened by a key press (no pointer position), it sits under the control that opened it; arrow
     keys, Home and End move between items, and Escape returns focus to that control (audit H6). */
  function menu(x, y, items) {
    document.querySelectorAll('.popmenu').forEach(n => n.remove());
    const opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    const back = () => { if (opener && opener.isConnected) opener.focus(); };
    const m = el('div', { class: 'popmenu', role: 'menu' }, items.map(it => it === null ? el('hr', { class: 'pm-hr' }) : (([t, fn, icon, key]) =>
      el('button', { role: 'menuitem', type: 'button', class: (icon || key) ? 'pm-ic' : null, onclick: () => { m.remove(); removeEventListener('pointerdown', close, true); back(); fn(); } },
        el('span', { class: 'pm-i', 'aria-hidden': 'true', svg: icon || null }),
        el('span', { class: 'pm-t', text: t }),
        key ? el('span', { class: 'pm-k', text: key }) : null))(it)));   /* null: a line between groups (item 7). optional 3rd: SVG icon; optional 4th: shortcut */
    document.body.append(m);
    if (!x && !y && opener) { const b = opener.getBoundingClientRect(); x = b.left; y = b.bottom + 2; }
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    m.querySelector('button').focus();
    const close = e => { if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', close, true); } };
    setTimeout(() => addEventListener('pointerdown', close, true));
    m.addEventListener('keydown', e => {
      const bs = [...m.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
      const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: bs.length - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); bs[(to + bs.length) % bs.length].focus(); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); m.remove(); removeEventListener('pointerdown', close, true); back(); }
    });
  }
  function dialog(title, ...body) {
    const hasBtns = body.some(n => n && n.classList && n.classList.contains('btns'));
    const d = el('dialog', { class: 'dlg', 'aria-label': title }, el('h2', { text: title }), ...body, hasBtns ? null : el('div', { class: 'btns end' }, U.button('Close', () => d.close(), 'primary')));
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
    return d;
  }

  /* ---------- theme ---------- */
  const theme = () => C.THEMES[prefs.theme === 'dark' ? 'dark' : 'light'];
  function applyTheme() {
    document.documentElement.dataset.theme = prefs.theme === 'dark' ? 'dark' : 'light';
    $('bTheme').setAttribute('aria-pressed', String(prefs.theme === 'dark'));
    $('bTheme').textContent = prefs.theme === 'dark' ? 'Day' : 'Night';
    if (state.view === 'learn') root.Learn.redraw();
    if (state.view === 'analyse') root.Wizard.render();
  }

  /* ---------- views ---------- */
  const VIEWS = ['start', 'data', 'analyse', 'learn', 'home', 'plan', 'questions', 'result', 'figures', 'report'];
  const PROJECT_VIEWS = ['plan', 'questions', 'data', 'result', 'figures', 'report', 'learn'], NEW_VIEWS = ['home', 'plan', 'questions', 'data', 'result', 'figures', 'report', 'learn'];
  function show(view) {
    if (root.TallyFormatBar && root.TallyFormatBar.close) root.TallyFormatBar.close();
    if (view !== 'data' && root.TallyIdentify && root.TallyIdentify.close) root.TallyIdentify.close();
    if (view !== 'data' && root.TallyChecklist && root.TallyChecklist.close) root.TallyChecklist.close();
    if (view !== 'data' && root.TallyPanel) root.TallyPanel.leave();   /* the question engine goes back to its own page */
    state.view = view;
    for (const v of VIEWS) $(v).hidden = v !== view;
    /* the new-look pages (sheet M1, plan P2, analyse A2) sit beside the left project list; Home stands alone */
    document.body.classList.toggle('inproj', PROJECT_VIEWS.includes(view));
    document.body.classList.toggle('nlook', NEW_VIEWS.includes(view));
    document.body.classList.toggle('ondata', view === 'data');   /* the datasheet with its right panel (panel.js) */
    document.body.classList.toggle('onlearn', view === 'learn');   /* Learn statistics uses its own lessons list without the Projects sidebar */
    for (const b of document.querySelectorAll('#views [data-view]')) b.setAttribute('aria-selected', String(b.dataset.view === view));
    if (view === 'analyse') root.Wizard.render();
    if (view === 'learn' && !$('learn').childElementCount) root.Learn.mount($('learn'), LESSONS, theme);
    if (view === 'learn') root.Learn.redraw();
    if (root.TallyShell) root.TallyShell.shown(view);
    /* after the shell, so a table opened from a file already has its project: the test bar and live pane (quick.js), then the guided panel if open */
    if (view === 'data') { if (root.TallyQuick) root.TallyQuick.shown(); root.Grid.render(true); if (panelOn()) root.TallyPanel.refresh(); root.Grid.focus(); }
  }
  document.querySelectorAll('#views [data-view]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.view !== 'learn' && !state.table) return show('start');
    show(b.dataset.view);
  }));

  /* ---------- the table ---------- */
  function setTable(t, why, path = null) {
    state.table = t;
    if (why !== 'undo') { state.path = path; state.saveBack = false; state.dirty = why === 'new' ? false : why === 'recovered'; root.Grid.reset(); }
    else markDirty();
    titles();
    root.Wizard.tableChanged();
    if (panelOn()) root.TallyPanel.refresh();
  }
  /* the guided panel acts only while it is open (quick.js "Check which test to use"; 8 Dec 2026): hidden, it never rewrites the sheet's labels */
  const panelOn = () => !!root.TallyPanel && (!root.TallyQuick || document.body.classList.contains('qguide'));
  function markDirty() { state.dirty = true; titles(); keepRecovery(); if (root.TallyShell) root.TallyShell.tableChanged(); if (panelOn()) root.TallyPanel.refresh(); }
  function titles() {
    const name = state.table ? state.table.name : '';
    $('docname').textContent = state.table ? `${state.dirty ? '• ' : ''}${name}` : '';
    $('docname').title = state.path || (state.table ? 'Not saved to a file yet' : '');
    document.title = state.table ? `${state.dirty ? '• ' : ''}${name} · Tally` : 'Tally';
    if (inTauri) invoke('set_title', { text: document.title }).catch(() => {});
  }
  let recTimer = 0;
  function keepRecovery() {
    clearTimeout(recTimer);
    recTimer = setTimeout(() => {
      try {
        /* arrival: the lines above the names and whether they are confirmed yet (sheet.js meta.above, meta.check), so a
           recovered table loses neither; a record saved before it has none */
        const m = state.table.meta || {}, arrival = m.above || m.check ? { above: m.above || null, check: m.check || null } : null;
        const text = JSON.stringify(Object.assign({ name: state.table.name, path: state.path, csv: D.tableToText(state.table, ',', { safe: false }), at: Date.now() }, arrival ? { arrival } : {}));
        if (text.length < 4e6) localStorage.setItem('tally.recovery', text); else localStorage.removeItem('tally.recovery');
      } catch { /* storage full or blocked: recovery is a convenience */ }
    }, 800);
  }
  const clearRecovery = () => { try { localStorage.removeItem('tally.recovery'); } catch { /* nothing kept */ } };
  function newTable() {
    return afterDiscard(() => {
      const t = { name: 'New table', rows: 50, cols: Array.from({ length: 8 }, (_, j) => ({ name: `Column ${j + 1}`, cells: new Array(50).fill('') })) };
      setTable(t, 'new'); show('data');
    });
  }
  /* the simulated silkworm sex by day example (job mixed-route, 29 Nov 2026): a project of its own with its datasheet
     (examples/silkworm-sex-days.csv, labelled in sheet.js) and the plan the questions would give: two sexes of different
     larvae, each weighed every day, so the Result page runs the mixed between-within ANOVA */
  function addSexDays() {
    const P = root.TallyProjects, N = (root.TrialChoice && root.TrialChoice.TEST_NAMES) || {};
    if (!P || !root.TallyShell) return;
    const p = P.addProject(tr('Silkworm sexes by day (simulated)'), null);
    p.title = tr('Weight of female and male silkworm larvae over a week (simulated data)'); p.example = 'silkdays';
    Object.assign(p.plan.answers, { org: 'silkworm', subject: 'larva', subjects: 'larvae', sex: 'both', measure: 'Weight', unit: 'mg', groups: ['Female', 'Male'], share: 'no',
      flow: { rows: { work: [[tr('Silkworm larvae, female and male (simulated data)'), 'o_org']], question: [[tr('Does weight change differently over the days in females and males?'), 'o_measures']],
        groups: [[tr('Female and male larvae, each weighed every day for 7 days'), 'n_groups']] }, choice: { id: 'mixedanova', name: N.mixedanova || '', k: 2, factors: 'one' } } });
    P.save(); root.TallyShell.openProject(p.id, 'data');
    say(tr('The silkworm sex by day example: 16 larvae, each weighed on 7 days. Simulated data for learning.'));
  }
  /* one small real example per field (job field-examples, 1 Dec 2026): a project with its datasheet (examples/field-*.csv,
     the manifest examples/field-examples.json) and the plan the questions would give; the source and licence are named
     in the project's title line and in the message */
  function addFieldExample(id, opts) {
    const P = root.TallyProjects, N = (root.TrialChoice && root.TrialChoice.TEST_NAMES) || {};
    const x = (root.TALLY_FIELD_EXAMPLES || []).find(f => f.id === id);
    if (!P || !root.TallyShell || !x) return null;
    const raw = !!(opts && opts.raw === true);
    if (P.draft) P.draft.drop();
    const existing = P.load().projects.find(q => q.example === x.id && !!q.rawExample === raw && !q.result && !(q.plan && q.plan.sealed));
    if (existing) {
      root.TallyShell.openProject(existing.id, 'data');
      say(raw ? tr('Loaded sample dataset. Use the Analyse menu above to explore or test it.') : tr(x.question) + ' ' + tr('Data: {0}').replace('{0}', x.source));
      return existing;
    }
    const p = P.addProject(tr(x.title), null);
    p.title = tr(x.title); p.example = x.id; p.source = x.source;
    p.studyNote = tr(x.question) + (x.source ? ' (' + tr('Source') + ': ' + x.source + ')' : '');
    if (raw) { p.rawExample = true; p.mode = 'quick'; }
    if (!raw) {
      Object.assign(p.plan.answers, x.answers, { flow: { rows: { work: [[tr(x.title), 'o_org']], question: [[tr(x.question), 'o_measures']] },
        choice: Object.assign({ name: N[x.choice.id] || '' }, x.choice) } });
    }
    P.save(); root.TallyShell.openProject(p.id, 'data');
    say(raw ? tr('Loaded sample dataset. Use the Analyse menu above to explore or test it.') : tr(x.question) + ' ' + tr('Data: {0}').replace('{0}', x.source));
    return p;
  }
  const fieldExamples = () => (root.TALLY_FIELD_EXAMPLES || []).map(x => [tr(x.field) + ': ' + tr(x.title), () => addFieldExample(x.id)]);
  function loadExample() {
    return afterDiscard(() => {
      setTable(D.example('silkworm'), 'new'); show('data');
      say(tr('The silkworm example: 24 larvae weighed on four days. Simulated data for learning.'));
    });
  }
  /* A question before unsaved changes are lost: the system's own dialog in the desktop app (block 7 of 2026-10-23,
     command `ask`); the browser's in the web version, which has no desktop bridge. */
  /* no question can be put (no desktop bridge and no browser confirm): the answer is No, so nothing is lost unasked */
  const ask = (title, message, ok) => inTauri ? invoke('ask', { title, message, ok, cancel: 'Cancel' }).catch(() => false) : typeof root.confirm === 'function' ? root.confirm(message) : false;
  /* true at once when nothing is unsaved; else the answer (a promise of it in the desktop app) */
  const confirmDiscard = () => !state.dirty || ask('Unsaved changes', 'Your table has changes that are not saved to a file. Continue and lose them?', 'Continue');
  /* runs go at once when nothing is unsaved (so callers stay synchronous), else after the user agrees */
  const afterDiscard = go => { const ok = confirmDiscard(); return ok && ok.then ? ok.then(yes => yes ? go() : undefined) : ok ? go() : undefined; };
  const ENCODING_NOTE = {
    utf16: ' It was saved as UTF-16 text, which Tally has read: check that names and numbers look right.',
    utf32: ' It was saved as UTF-32 text, which Tally has read: check that names and numbers look right.',
    'windows-1252': ' It is not saved as UTF-8 text, so Tally read it as Windows text: check that names with accents or symbols look right.',
  };
  /* any failure while opening is told to the user, never left silent */
  const cannotOpen = (name, e) => { console.error(e); say(e && e.plain ? `Could not open ${name}: ${e.message}` : `Could not open ${name}: Tally could not read it as a table.`, 'error'); };
  /* An Excel workbook is told by its name or by its first bytes (a zip, or the older .xls container), never read as
     text: before 29 Nov 2026 an .xlsx opened as a table of unreadable characters (tests/open-file-page.test.mjs). */
  const isWorkbook = (b, name) => /\.xls[xmb]?$/i.test(name) || (b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && ((b[2] === 3 && b[3] === 4) || (b[2] === 5 && b[3] === 6))) || (b.length > 3 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0);
  /* Paste and .xlsx (Daniel, 29 Nov 2026); the Open box offers only .xlsx (app.html, trial-gaps g, 5 Dec 2026). A .csv
     (commas) or .tsv (tabs) that reaches here anyway (dropped, Open with, a file Tally saved) still opens, the files Tally's
     Save writes (the manager's ruling of 29 Nov), each by its own delimiter, never guessed. Any other file is refused in plain
     words, before it is read as text. */
  const fileKind = name => { const m = /\.(csv|tsv)$/i.exec(name); return m ? m[1].toLowerCase() : null; };
  function openBytes(bytes, name, path) {
    if (root.TallyExcel && isWorkbook(bytes, name)) return openWorkbook(bytes, name);
    const kind = fileKind(name);
    if (!kind) return say(tr('Tally opens Excel workbooks (.xlsx). For a CSV file, open it in Excel and paste the data in.') + (/\.txt$/i.test(name) ? ' ' + tr('A .txt table saved by an earlier Tally opens once its name ends in .tsv.') : ''), 'warn');
    let d; try { d = D.decodeBytes(bytes); } catch (e) { return cannotOpen(name, e); }
    openText(d.text, name, path, kind, d.note);
  }
  /* The workbook's first shown sheet with data, through Tally's own reader (excel-xlsx.js; it never throws). The
     table has no path: Save never writes over the workbook, it asks where to save a CSV. Every word from the file
     (cells, sheet names, the reader's messages) reaches the page as text (say and the grid set text, never markup). */
  async function openWorkbook(bytes, name) {
    const r = await root.TallyExcel.readXlsx(bytes, { name });
    if (!r || !r.ok) return say(tr('Could not open {name}: {message}', { name, message: r && r.message ? r.message : tr('Tally could not read it as a table.') }), 'error');
    const stem = name.replace(/\.xls[xmb]?$/i, '');
    let w; try { w = D.workbookTable(r, stem); } catch (e) { return cannotOpen(name, e); }
    if (!w) return say(tr('{name} has no sheet with data in it.', { name }), 'warn');
    const notes = w.others > 0 ? [trn(w.others, 'Tally opened the sheet {sheet}; the workbook has {n} other sheet.', 'Tally opened the sheet {sheet}; the workbook has {n} other sheets.', { sheet: w.sheet })] : [];
    if (w.hidden) notes.push(tr('Rows or columns hidden in Excel are shown here.'));
    for (const x of r.warnings || []) if (x && typeof x.message === 'string' && (x.sheet === undefined || x.sheet === w.sheet)) notes.push(x.message);
    try { opened(arrived(w.rows, stem), name, null, notes); } catch (e) { cannotOpen(name, e); }
  }
  /* rows from a file as the sheet's data, the detector's suggestion pre-marked, to be confirmed in the right panel (sheet.js arrive) */
  const arrived = (rows, stem, delim) => root.TallySheet.arrive({ name: stem, cols: [], rows: 0 }, rows, delim);
  function openText(text, name, path, kind, note = null) {
    try {
      const p = D.readFileText(text, kind), rows = p.rows;
      if (!rows.length) return say(tr('{name} has no table in it.', { name }), 'warn');
      const t = arrived(rows, name.replace(/\.(csv|tsv)$/i, ''), p.delim);
      opened(t, name, path, ENCODING_NOTE[note] ? [ENCODING_NOTE[note].trim()] : []);
    } catch (e) { cannotOpen(name, e); }
  }
  /* shows a table just read from a file and says what was opened. The size told is the file's own table, counted
     before the Datasheet adds its empty rows and columns (before 29 Nov 2026 those were counted in). */
  function opened(t, name, path, notes) {
    const rows = t.rows, cols = t.cols.length;
    const mixed = t.cols.filter(c => D.columnInfo(c).kind === 'mixed').map(c => c.name);
    const long = t.cols.filter(c => c.cells.some(D.tooManyDigits)).map(c => c.name);
    setTable(t, 'new', path);
    addRecent(path, name);
    show('data');
    const longNote = long.length ? ` ${long.join(', ')} hold${long.length === 1 ? 's' : ''} numbers with more digits than Tally can keep exactly (such as long ids, or values too small to hold): they are kept as text, never changed.` : '';
    say(tr('Opened {name}: {rows}, {cols}.', { name, rows: trn(rows, '{n} row', '{n} rows', { n: rows.toLocaleString('en-GB') }), cols: trn(cols, '{n} column', '{n} columns') })
      + (mixed.length ? ` ${mixed.join(', ')} mix${mixed.length === 1 ? 'es' : ''} numbers and text: text cells are left out of calculations, never turned into 0.` : '') + longNote + notes.map(n => ' ' + n).join(''), mixed.length || long.length || notes.length ? 'warn' : 'info');
  }
  /* A recovered table always asks where to save: a path kept in localStorage could have been changed, so it is
     not trusted. A table too large or damaged to read is reported, and can be discarded. */
  function restoreRecovery(rec) {
    let t;
    try { t = D.tableFromText(rec.csv, rec.name, { header: true }); } catch (e) { return cannotOpen(rec.name, e); }
    const a = rec.arrival && typeof rec.arrival === 'object' ? rec.arrival : null;   /* checked as a saved sheet's details are (sheet.js cleanMeta) */
    if (a && root.TallySheet) root.TallySheet.applyMeta(t, { cols: [], marks: {}, above: a.above, check: a.check });
    setTable(t, 'recovered', null); show('data');
  }
  function addRecent(path, name) {
    if (!path) return;
    prefs.recent = [{ path, name }, ...prefs.recent.filter(r => r.path !== path)].slice(0, 8); savePrefs(); startScreen();
  }

  /* ---------- files: desktop bridge or browser ---------- */
  const base = p => p.split(/[\\/]/).pop();
  const enc = new TextEncoder();
  const readPicked = async fl => { let bytes; try { bytes = new Uint8Array(await fl.arrayBuffer()); } catch (e) { return cannotOpen(fl.name, e); } const was = state.table; await openBytes(bytes, fl.name, null); await noteSource(was, bytes, fl.name, fl.lastModified); };
  /* the original file is not kept; its name, size, date and fingerprint are (Daniel, 2 Dec 2026), with the project's datasheet */
  async function noteSource(was, bytes, name, modified) {
    if (!state.table || state.table === was) return;   /* nothing was opened */
    let sha256 = null;
    try { sha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join(''); } catch { /* no fingerprint here */ }
    const when = Number.isFinite(modified) ? new Date(modified) : null;
    state.table.source = { name: name.slice(0, 260), size: bytes.length, modified: when && !Number.isNaN(when.getTime()) ? when.toISOString() : null, sha256 };
    if (root.TallyShell) root.TallyShell.tableChanged();
  }
  /* `chosen`: picked this session (Open, drop, command line, Open with), so Save may write back to it. A table from
     the Recent list is read only until it is chosen in the Save dialog (desktop host, read_file). */
  async function openPath(path, chosen = true) {
    try { const bytes = new Uint8Array(await invoke('read_file', { path })); const was = state.table; await openBytes(bytes, base(path), path); await noteSource(was, bytes, base(path), null); if (state.path === path) state.saveBack = chosen; }
    catch (e) { say(`Could not open ${base(path)}: ${e}`, 'error'); }
  }
  async function openFile() {
    const ok = confirmDiscard(); if (!(ok && ok.then ? await ok : ok)) return;
    if (inTauri) { const picked = await invoke('open_dialog', {}).catch(e => { say(String(e), 'error'); return []; }); if (picked && picked[0]) await openPath(picked[0]); return; }
    $('fileIn').value = ''; $('fileIn').click();
  }
  $('fileIn').addEventListener('change', async () => { const fl = $('fileIn').files[0]; if (fl) await readPicked(fl); });
  /* A file name safe on Windows, macOS and Linux: no path separators or characters Windows forbids, no
     control or text-direction characters (which can disguise an extension), no trailing dot or space, at most
     120 characters, and never a name Windows reserves for a device (CON, NUL, COM1, LPT1 and the like). */
  function safeName(stem) {
    let s = String(stem).replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, '_');
    s = Array.from(s).slice(0, 120).join('').replace(/[. ]+$/, '');
    if (!s) s = 'Table';
    if (/^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])(\.|$)/i.test(s.trim())) s = '_' + s;
    return s;
  }
  function delimFor(name) { return /\.tsv$/i.test(name) ? '\t' : ','; }
  /* the table Save writes to without a dialog: one chosen or saved this session, never one only read from Recent */
  const saveBackTo = () => (inTauri && state.path && state.saveBack && /\.(csv|tsv)$/i.test(state.path) ? state.path : null);
  /* the lines above the names (sheet.js meta.above) go into the saved file, so nothing of the file is lost */
  const above = () => (state.table && state.table.meta && state.table.meta.above) || null;
  async function save(asNew) {
    if (!state.table) return;
    const suggested = (state.path ? base(state.path) : safeName(state.table.name) + '.csv');
    try {
      if (inTauri) {
        let path = !asNew && saveBackTo() ? saveBackTo() : await invoke('save_dialog', { name: suggested, near: state.path });
        if (!path) return;
        await invoke('write_file', enc.encode(D.tableToText(state.table, delimFor(path), { above: above() })), { headers: { 'x-path': encodeURIComponent(path) } });
        state.path = path; state.saveBack = true; state.table.name = base(path).replace(/\.(csv|tsv)$/i, '');
        state.dirty = false; titles(); clearRecovery(); addRecent(path, base(path)); say(`Saved ${base(path)}.`);
      } else {
        download(suggested, D.tableToText(state.table, delimFor(suggested), { above: above() }), 'text/csv');
        state.dirty = false; titles(); clearRecovery(); say(`Saved ${suggested} to your Downloads folder.`);
      }
    } catch (e) { say(`Could not save: ${e}`, 'error'); }
  }
  function download(name, data, mime) {
    const a = el('a', { href: URL.createObjectURL(new Blob([data], { type: mime })), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  /* returns the path chosen in the desktop app (null in a browser, when cancelled or on failure); near: a path chosen
     this session whose folder the Save dialog opens in (the Word file, for its proof file) */
  async function saveFile(name, data, mime, near) {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    if (!inTauri) { download(name, bytes, mime); say(`Saved ${name} to your Downloads folder.`); return null; }
    try {
      const path = await invoke('save_dialog', { name, near: near || state.path }); if (!path) return null;
      await invoke('write_file', bytes, { headers: { 'x-path': encodeURIComponent(path) } });
      say(`Saved ${base(path)}.`);
      return path;
    } catch (e) { say(`Could not save: ${e}`, 'error'); return null; }
  }

  /* PNG at a chosen resolution, with the resolution written into the file (pHYs) so Word and journals see
     the intended physical size: the figure's width in CSS pixels at 96 per inch. */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function withDpi(png, dpi) {
    const ppm = Math.round(dpi / 0.0254), chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
    dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
    dv.setUint32(17, crc32(chunk.subarray(4, 17)));
    const out = new Uint8Array(png.length + 21);
    out.set(png.subarray(0, 33)); out.set(chunk, 33); out.set(png.subarray(33), 54);
    return out;
  }
  function savePng(name, svg, dpi) {
    const w = +(/width="([\d.]+)"/.exec(svg) || [0, 600])[1], h = +(/height="([\d.]+)"/.exec(svg) || [0, 400])[1], k = dpi / 96;
    const img = new Image();
    img.onload = () => {
      const cv = el('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      const g = cv.getContext('2d'); g.scale(k, k); g.drawImage(img, 0, 0, w, h);
      cv.toBlob(async b => { const png = new Uint8Array(await b.arrayBuffer()); saveFile(name, withDpi(png, dpi), 'image/png'); }, 'image/png');
    };
    img.onerror = () => say('Could not draw the figure as a picture.', 'error');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); say('Copied. Paste it into your document.'); }
    catch {
      const ta = el('textarea', { style: { position: 'fixed', opacity: '0' } }); ta.value = text; document.body.append(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); say(ok ? 'Copied. Paste it into your document.' : 'Copying is not allowed here.', ok ? 'info' : 'warn');
    }
  }

  /* ---------- start screen ---------- */
  function startScreen() {
    const rec = readRecovery();
    const drop = el('div', { class: 'drop', tabindex: '0', role: 'button', 'aria-label': tr('Open a table: click, or drop an Excel workbook (.xlsx) here'), onclick: openFile, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFile(); } } },
      el('div', { class: 'dropicon', 'aria-hidden': 'true', svg: '<svg viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M24 30V8M15 17l9-9 9 9"/><path d="M8 30v8a2 2 0 0 0 2 2h28a2 2 0 0 0 2-2v-8"/></svg>' }),
      el('b', { text: tr('Drop a table here') }), el('span', { text: tr('An Excel workbook (.xlsx), or paste straight from Excel on the Data page') }), U.button('Open a file', e => { e.stopPropagation(); openFile(); }, 'primary'));
    const more = U.button('More', e => menu(e.clientX, e.clientY, moreItems()), 'quiet');
    const recent = inTauri && prefs.recent.length ? el('div', { class: 'recent' }, el('h3', { text: 'Recent' }), prefs.recent.map(r => el('div', { class: 'ritem' },
      U.button(r.name, async () => { if (await confirmDiscard()) openPath(r.path, false); }, 'link'), el('small', { text: r.path }),
      U.button('×', () => { prefs.recent = prefs.recent.filter(x => x.path !== r.path); savePrefs(); startScreen(); }, 'x')))) : null;
    $('start').replaceChildren(el('div', { class: 'startbox' },
      el('div', { class: 'hello' }, el('div', { class: 'biglogo', svg: (root.OSCAIL_LOGOS_MAP && root.OSCAIL_LOGOS_MAP.tally.svg) || '' }), el('h1', { text: 'Tally' }), el('p', { text: 'Tables, statistics and graphs, with the reasons behind every test.' })),
      rec && rec.csv ? el('div', { class: 'msg info' }, `Unsaved work from ${new Date(rec.at).toLocaleString('en-GB')}: ${rec.name}. `, U.button('Restore it', () => restoreRecovery(rec), 'link'), ' ', U.button('Discard', () => { clearRecovery(); startScreen(); }, 'link')) : null,
      drop,
      el('div', { class: 'starts' },
        el('button', { type: 'button', class: 'startcard', onclick: newTable }, el('b', { text: 'New table' }), el('span', { text: 'Type or paste your measurements' })),
        el('button', { type: 'button', class: 'startcard learncard', onclick: () => show('learn') }, el('b', { text: 'Learn statistics' }), el('span', { text: 'Ten interactive lessons: why a test fits, and what it assumes' }))),
      recent,
      el('div', { class: 'foot' }, more, el('span', { class: 'quiet', text: 'Your data never leave this computer.' }))));
  }
  function moreItems() {
    const items = [['Shortcuts and tips', shortcuts], ['About Tally', about], ['Oscail Institute (the other programs)', suite]];
    if (root.TallyShell && root.TallyShell.resetLocalData) items.unshift(['Reset local data…', root.TallyShell.resetLocalData]);
    return items;
  }
  function shortcuts() {
    dialog('Shortcuts and tips', U.kv([['Ctrl+O', 'Open a table'], ['Ctrl+S', 'Save'], ['Ctrl+Shift+S', 'Save as'], ['Ctrl+V', 'Paste cells from Excel at the selected cell'],
      ['Ctrl+C', 'Copy the selected cells'], ['Ctrl+Z, Ctrl+Y', 'Undo, redo'], ['Arrow keys, Enter, Tab', 'Move; Enter or typing edits a cell'], ['Shift+arrows or Shift+click', 'Select a block of cells'],
      ['Double-click a column name', 'Rename it; right-click for more'], ['Hover over any dot or bar', 'See its value']]),
      el('p', { text: 'Cells keep exactly what you type. Tally reads numbers only when you analyse a column, and never turns text or blanks into 0.' }));
  }
  function aboutChecks() {
    const rows = root.TALLY_CHECKS || [];
    if (!rows.length) return null;
    return el('div', { class: 'about-checks' }, el('b', { text: tr('How Tally\'s answers are checked') }),
      el('p', { text: tr('The tests below were compared with an outside tool before release.') }),
      el('ul', {}, rows.map(r => el('li', { text: `${r.name}: ` + r.tools.map(t => trn(t.cases, '{tool} ({n} case)', '{tool} ({n} cases)', { tool: t.tool })).join(', ') }))));
  }
  function about() {
    dialog('About Tally', el('p', {}, el('b', { text: 'Tally v1.0-beta (Public Beta)' }), ', part of Oscail Institute: free, open-source programs for scientists and anyone working with data.'),
      el('p', { class: 'beta-note', text: root.TALLY_BETA_NOTICE || '' }),
      el('p', { text: 'Every statistic is calculated by Tally\'s own engine. Tally includes some third-party parts under their own licences: the Shapiro-Wilk coefficients, transcribed from SciPy (BSD-3-Clause), and the Rust crates inside the desktop program. They are listed below.' }),
      aboutChecks(),
      el('pre', { class: 'licence', text: 'MIT License\n\nCopyright (c) 2026 Daniel Brady\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.' }),
      el('p', { text: 'Tally includes other people\'s software under their own licences. THIRD_PARTY_LICENSES.md lists them; THIRD_PARTY_NOTICES.txt holds their licence texts in full. Both files are in Tally\'s install folder.' }),
      root.TALLY_THIRD_PARTY ? el('pre', { class: 'licence', text: root.TALLY_THIRD_PARTY }) : null);
  }
  function suite() {
    const map = root.OSCAIL_LOGOS_MAP || {}, s = root.OSCAIL_SUITE || { name: 'Oscail Institute', tagline: '' };
    dialog(`${s.name}`, el('p', { text: `"${s.tagline}" Oscail means "open" in Irish. Each program is complete on its own, with a one-word name.` }),
      el('div', { class: 'suite' }, Object.entries(map).map(([id, m]) => el('div', { class: 'scard' + (id === 'tally' ? ' me' : '') }, el('div', { class: 'slogo', svg: m.svg }),
        el('div', {}, el('b', { text: m.name }), el('small', { text: m.role }), id === 'tally' ? el('small', { text: 'This program' }) : el('small', { text: 'Available now' }))))));
  }

  /* ---------- keyboard ---------- */
  addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 'o') { e.preventDefault(); openFile(); }
    else if (mod && k === 's') { e.preventDefault(); save(e.shiftKey); }
    else if (e.key === 'F5' || (mod && k === 'r')) { if (inTauri) e.preventDefault(); }
  });
  /* drop a file anywhere (browser); the desktop app receives drops through the bridge */
  addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dragging'); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
  addEventListener('drop', async e => {
    e.preventDefault(); document.body.classList.remove('dragging');
    const fl = e.dataTransfer && e.dataTransfer.files[0];
    if (fl && await confirmDiscard()) await readPicked(fl);
  });
  addEventListener('beforeunload', e => { if (state.dirty && !inTauri) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- start ---------- */
  $('bOpen').addEventListener('click', openFile);
  $('bSave').addEventListener('click', e => menu(e.clientX, e.clientY, [[saveBackTo() ? `Save to ${base(saveBackTo())}` : inTauri ? 'Save…' : 'Save', () => save(false)], ['Save as…', () => save(true)]]));
  $('bTheme').addEventListener('click', () => { prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark'; savePrefs(); applyTheme(); });
  $('bMore').addEventListener('click', e => menu(e.clientX, e.clientY, [['New table', newTable], ...moreItems()]));
  $('brand').addEventListener('click', () => { state.table ? show('data') : show('start'); });

  const api = {
    table: () => state.table, setTable, changed: markDirty, columnsChanged: () => root.Wizard.tableChanged(), say, menu, th: theme,
    openLesson: id => { show('learn'); root.Learn.open(id); }, loadExample: () => { const r = loadExample(), then = () => { root.Wizard.presetSilkworm(); show('analyse'); }; if (r && r.then) r.then(then); else then(); },
    saveFile, savePng, copy, lessonOpened: () => {},
    show, openFile, save, newTable, shortcuts, about, suite, dialog, theme: () => prefs.theme, addSexDays, addFieldExample, fieldExamples,
    /* one line of text from the user (a reason, a note) in the page's own dialog; nothing happens on Cancel */
    askText: (title, label, value, done) => {
      const ta = el('textarea', { 'aria-label': label, maxlength: '300' }); ta.value = value || '';
      const d = el('dialog', { class: 'dlg asktext', 'aria-label': title }, el('h2', { text: title }), el('label', { text: label }), ta,
        el('div', { class: 'btns end' }, U.button('Cancel', () => d.close()), U.button('OK', () => { const v = ta.value.trim(); if (!v) { ta.focus(); return; } d.close(); done(v); }, 'primary')));
      d.addEventListener('close', () => d.remove());
      document.body.append(d); d.showModal(); ta.focus();
    },
    sheetTitle: () => { const p = root.TallyProjects && root.TallyProjects.project(); return p ? p.title : (state.table ? state.table.name : ''); },
    toggleTheme: () => { prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark'; savePrefs(); applyTheme(); },
    /* a project's datasheet: shown without the unsaved-changes question (the project keeps it) */
    projectTable: t => { setTable(t, 'new'); state.dirty = false; titles(); },
    /* the yes-or-no question above (a promise of it in the desktop app), the unsaved-changes one, and dropping unsaved changes (Reset local data, shell.js) */
    ask, confirmDiscard, discardChanges: () => { state.dirty = false; },
  };
  root.TallyApp = api;
  U.tooltips();
  root.Grid.mount($('data'), api);
  root.Wizard.mount($('analyse'), LESSONS, api);
  applyTheme();
  startScreen();
  if (!document.body.classList.contains('nlook')) show('start');
  document.addEventListener('DOMContentLoaded', () => { if (!root.TallyShell) document.body.classList.remove('boot-hide'); });

  if (inTauri) {
    const listen = (ev, fn) => invoke('plugin:event|listen', { event: ev, target: { kind: 'Any' }, handler: root.__TAURI_INTERNALS__.transformCallback(fn) });
    listen('tally://open', async e => { const p = e.payload && e.payload.paths && e.payload.paths[0]; if (p && await confirmDiscard()) openPath(p); });
    listen('tally://drag', e => document.body.classList.toggle('dragging', !!e.payload));
    listen('tally://request-close', async () => { if (!state.dirty || await ask('Unsaved changes', 'Your table has changes that are not saved. Close Tally anyway?', 'Close Tally')) invoke('close_app'); });
    /* nothing goes along: which files may be read is the bridge's own record, never the page's recent list */
    invoke('ready', {}).then(r => { if (r && r.paths && r.paths[0]) openPath(r.paths[0]); }).catch(e => say('Desktop bridge: ' + e, 'error'));
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
