/* The trial's suggestions and the send-back file (job send-back, 2 Dec 2026; Daniel, 25 Nov, scope page Q68, 1 Dec: address tallytrial@oscail.app).
   A suggestion is written on a screen already seen or a question already asked. The file is plain text with fixed labels: the version, the date,
   the tests run, each question reached with the answer chosen from Tally's own fixed choices, and the suggestions exactly as written.
   It holds no data: no sheet values, no names, no typed answers, no results. Every word the user supplied inside a question is masked as
   "[your word for the ...]". The file's labels are a format, read by Tally, and are not translated; every word on screen goes through tr().
   Nothing is sent by the program: the dashboard saves the file and opens the user's own email. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  /* the record lives in the project's own question run (qflow.js keeps it, under that record's existing storage name); this file touches no storage */
  let back = null;
  const use = b => { back = b; };
  const ADDRESS = 'tallytrial@oscail.app';
  const MAX_TEXT = 2000, MAX_ITEMS = 200;
  const SCREENS = { home: 'Projects', plan: 'Plan', data: 'Datasheet', analyse: 'Choose test', result: 'Result', figures: 'Figures', report: 'Report', learn: 'Learn' };
  /* option lists Tally writes itself; every other named list is made from the user's own columns, groups or words and is never kept */
  const FIXED_LISTS = ['source_options'];
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const tr = (s, v) => (root.TALLY_T && root.TALLY_T.tr ? root.TALLY_T.tr(s, v) : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && own(v, k) ? v[k] : m)));
  const CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f؜‎‏‪-‮⁦-⁩]/g;
  const clean = (s, n) => String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(CTRL, '').slice(0, n);
  const ref = r => typeof r === 'string' && /^(screen:[a-z]{2,12}|q:[A-Za-z0-9_]{1,40})$/.test(r);

  /* ---- the record of a project: what the user wrote and the screens seen; read as untrusted text ---- */
  function load(pid) {
    let o = null;
    try { o = back ? back.get(pid) : null; } catch { o = null; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
    const items = (Array.isArray(o.items) ? o.items : []).filter(i => i && ref(i.ref) && typeof i.text === 'string' && i.text.trim()).slice(0, MAX_ITEMS).map(i => ({ ref: i.ref, text: clean(i.text, MAX_TEXT) }));
    const seen = (Array.isArray(o.seen) ? o.seen : []).filter(v => typeof v === 'string' && own(SCREENS, v)).filter((v, i, a) => a.indexOf(v) === i);
    return { items, seen };
  }
  function save(pid, o) { try { if (back) back.put(pid, o); } catch { /* not kept: lasts while the page is open */ } return o; }
  function see(pid, view) { if (!pid || !own(SCREENS, view)) return; const o = load(pid); if (!o.seen.includes(view)) { o.seen.push(view); save(pid, o); } }
  function add(pid, r, text, at) {
    text = clean(text, MAX_TEXT); if (!pid || !ref(r) || !text.trim()) return false;
    const o = load(pid); if (Number.isInteger(at) && o.items[at]) o.items[at] = { ref: r, text }; else if (o.items.length < MAX_ITEMS) o.items.push({ ref: r, text }); else return false;
    save(pid, o); return true;
  }
  function remove(pid, at) { const o = load(pid); if (!o.items[at]) return false; o.items.splice(at, 1); save(pid, o); return true; }

  /* ---- the questions reached, and the answer each one holds ---- */
  const mask = s => String(s == null ? '' : s).replace(/\{([A-Za-z0-9_]+)\}/g, (m, n) => '[your word for the ' + n.replace(/_/g, ' ') + ']');
  function optionList(def, pack) {
    if (Array.isArray(def.options)) return def.options;
    if (typeof def.options === 'string' && FIXED_LISTS.includes(def.options)) { const p = root.TRIAL_PACKS && root.TRIAL_PACKS[pack]; return p && Array.isArray(p[def.options]) ? p[def.options] : null; }
    return null;
  }
  /* the answer as text, or null when it was typed or built from the user's own words (those are never kept) */
  function answerText(def, a, pack) {
    if (a === undefined || a === null || typeof a !== 'object' || a.typein || a.text !== undefined) return null;
    if (def.type !== 'choice' && def.type !== 'multi') return null;
    const list = optionList(def, pack); if (!list) return null;
    const ids = Array.isArray(a.ids) ? a.ids : (typeof a.id === 'string' ? [a.id] : []);
    const labels = ids.map(id => list.find(o => o && o.id === id)).filter(o => o && typeof o.label === 'string' && !(o.typein || /type it/i.test(o.label))).map(o => mask(o.label));
    return labels.length ? labels.join('; ') : null;
  }
  /* the wording a question was asked in: a finished study (results collected or seen) has its past form, as the engine shows it (engine.js finished(), tense(), ov());
     the field pack's own wording first. Fault 11 of the trial walk, 3 Dec 2026 */
  function asked(d, answers, pack) {
    const g = answers && own(answers, 'g_data') ? answers.g_data : null, past = !!g && (g.id === 'collected' || g.id === 'seen');
    const P = root.TRIAL_PACKS && own(root.TRIAL_PACKS, pack) ? root.TRIAL_PACKS[pack] : null, o = P && P.overrides && own(P.overrides, d.id) ? P.overrides[d.id] : null;
    const pick = x => (x && typeof x === 'string' ? x : null);
    if (o && pick(o.text)) return (past && pick(o.text_done)) || o.text;
    return (past && pick(d.text_done)) || d.text;
  }
  /* reached: the flow ids from the engine's way back, the answered questions and the question on view, in flow order; only real questions.
     also: flow ids reached before (a question that carries a suggestion was on view when it was written) */
  function reached(flow, history, at, answers, screens, pack, also) {
    const done = Object.keys(answers || {}).map(id => flow.indexOf(id)).filter(i => i >= 0);   // answered questions count even when the engine's way back was reset by another screen
    const idx = [...new Set((Array.isArray(history) ? history : []).concat(done, Number.isInteger(at) && at >= 0 ? [at] : [], Array.isArray(also) ? also : []).filter(i => Number.isInteger(i) && i >= 0 && i < flow.length))].sort((a, b) => a - b);
    const by = Object.create(null); for (const s of screens || []) if (s && typeof s.id === 'string') by[s.id] = s;
    const out = [];
    for (const i of idx) {
      const d = by[flow[i]]; if (!d || typeof d.text !== 'string') continue;
      out.push({ id: d.id, n: out.length + 1, text: asked(d, answers, pack), type: d.type, answer: answerText(d, answers && answers[d.id], pack) });
    }
    return out;
  }
  /* the questions of a project's own stored run (qflow.js record), whichever project is open: the send-back file from the project page. Fault 3, 3 Dec 2026 */
  function questionsOf(run, flow, screens, items) {
    if (!run || typeof run !== 'object' || !Array.isArray(flow)) return [];
    const answers = run.answers && typeof run.answers === 'object' && !Array.isArray(run.answers) ? run.answers : {};
    const also = (Array.isArray(items) ? items : []).filter(i => i && ref(i.ref) && i.ref.startsWith('q:')).map(i => flow.indexOf(i.ref.slice(2))).filter(i => i >= 0);
    return reached(flow, run.history, run.at, answers, screens, typeof run.pack === 'string' ? run.pack : null, also);
  }

  /* ---- the file ---- */
  const lines = (label, text) => label + ' ' + clean(text, MAX_TEXT).split('\n').join('\n  ');
  function fileText(o) {
    const L = ['Tally trial suggestions. No data.', 'Tally version: ' + clean(o.version, 40), 'Saved: ' + clean(o.date, 40)];
    const tests = (o.tests || []).filter(t => typeof t === 'string' && t).map(t => clean(t, 120));
    L.push('Tests run: ' + (tests.length ? tests.join('; ') : 'none yet'), '');
    const q = o.questions || [], num = Object.create(null); for (const x of q) num[x.id] = x.n;
    for (const x of q) { L.push(lines('Question ' + x.n + ':', mask(x.text))); if (x.answer) L.push(lines('Answer:', x.answer)); }
    if (q.length) L.push('');
    for (const s of o.suggestions || []) {
      if (s.ref.startsWith('q:')) { const id = s.ref.slice(2); if (num[id]) L.push(lines('Suggestion on question ' + num[id] + ':', s.text)); }
      else L.push(lines('Suggestion on screen ' + (SCREENS[s.ref.slice(7)] || s.ref.slice(7)) + ':', s.text));
    }
    return L.join('\n') + '\n';
  }
  const pad = n => String(n).padStart(2, '0');
  const fileName = d => 'tally-suggestions-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.txt';
  const mailto = (name, text) => 'mailto:' + ADDRESS + '?subject=' + encodeURIComponent('Tally trial suggestions') + '&body=' + encodeURIComponent(
    (text.length <= 1500 ? text : '') + '\n' + tr('Please attach the saved file {name}.', { name }));

  /* the project's tests run, by Tally's own names; no values */
  const testsOf = p => (p && Array.isArray(p.runs) ? p.runs : []).map(r => (r && (r.name || r.test)) || '').filter((t, i, a) => t && a.indexOf(t) === i);

  /* ---- the window: the comment band's own box, switched to suggestion mode (the band is the one box, Daniel 25 Nov) ---- */
  let ui = null;
  function mount(bandEl, host) {
    const doc = root.document, el = (t, c, x) => { const e = doc.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
    const sec = el('section', 'sg'); sec.setAttribute('aria-label', tr('Suggestion'));
    const top = el('div', 'sg-top'), sel = el('select', 'sg-topic'), x = el('button', 'sg-x', '×');
    sel.setAttribute('aria-label', tr('Suggestion about')); x.type = 'button'; x.setAttribute('aria-label', tr('Close'));
    top.append(sel, x);
    const lab = el('label', 'band-h'); lab.htmlFor = 'sg-text';
    const box = el('textarea'); box.id = 'sg-text'; box.maxLength = MAX_TEXT;
    const addB = el('button', 'btn sg-add', tr('Add suggestion')); addB.type = 'button';
    const wrap = el('div', 'sg-list'), head = el('b', '', tr('Written so far')), list = el('ul'); wrap.append(head, list);
    sec.append(top, lab, box, addB, wrap); bandEl.querySelector('.band-in').appendChild(sec);
    let editing = null, topics = [];
    const topicsNow = () => {
      const pid = host.pid(), o = load(pid), t = [];
      for (const v of o.seen) t.push({ ref: 'screen:' + v, label: tr('Suggestion about {x}', { x: tr(SCREENS[v]) }) });
      for (const q of host.reached()) { const s = host.fill(q.text); t.push({ ref: 'q:' + q.id, label: tr('Question {n}', { n: q.n }) + ': ' + (s.length > 56 ? s.slice(0, 55) + '…' : s) }); }
      return t;
    };
    const wording = () => { lab.textContent = sel.value.startsWith('q:') ? tr('How would you ask this question?') : tr('What would you change?'); };
    const labelOf = r => { const t = topics.find(i => i.ref === r); return t ? t.label : ''; };
    function draw(want) {
      topics = topicsNow(); sel.replaceChildren(...topics.map(t => { const o = el('option', '', t.label); o.value = t.ref; return o; }));
      if (want && topics.some(t => t.ref === want)) sel.value = want; wording();
      const items = load(host.pid()).items; list.replaceChildren(...items.map((it, i) => {
        const li = el('li'), b = el('button', 'sg-row', ''), r = el('button', 'sg-rm', '×');
        b.type = r.type = 'button'; if (it.ref !== sel.value) b.append(el('small', '', labelOf(it.ref) || it.ref)); b.append(doc.createTextNode(it.text.length > 90 ? it.text.slice(0, 89) + '…' : it.text));
        b.onclick = () => { editing = i; draw(it.ref); box.value = it.text; box.focus(); };
        r.setAttribute('aria-label', tr('Remove')); r.onclick = () => { remove(host.pid(), i); editing = null; draw(sel.value); };
        li.append(b, r); return li;
      })); wrap.hidden = !items.length;
    }
    sel.onchange = () => draw(sel.value);
    addB.onclick = () => { if (add_(sel.value, box.value)) { box.value = ''; editing = null; draw(sel.value); box.focus(); } };
    const add_ = (r, t) => add(host.pid(), r, t, editing === null ? undefined : editing);
    const shut = () => { if (bandEl.dataset.moved !== '1') bandEl.style.left = ''; bandEl.classList.remove('sg-on'); doc.body.classList.remove('tband-open'); host.shut && host.shut(); };
    x.onclick = shut; sec.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); shut(); if (ui.opener) ui.opener.focus(); } });
    /* the keyboard reaches the box as if it stood just after the button that opened it: Tab from that button goes in, Tab from its last
       control goes on to the control after the button, Shift+Tab from its first goes back to the button (10 Dec 2026) */
    const canFocus = e => !e.disabled && e.tabIndex >= 0 && e.getClientRects().length > 0;
    const inBox = () => [...sec.querySelectorAll('button, select, textarea, input, a[href]')].filter(canFocus);
    sec.addEventListener('keydown', e => {
      if (e.key !== 'Tab' || !ui.opener || !ui.opener.isConnected) return;
      const f = inBox(); if (!f.length) return;
      if (e.shiftKey && doc.activeElement === f[0]) { e.preventDefault(); ui.opener.focus(); }
      else if (!e.shiftKey && doc.activeElement === f[f.length - 1]) {
        const all = [...doc.querySelectorAll('button, select, textarea, input, a[href], [tabindex]')].filter(n => canFocus(n) && !bandEl.contains(n));
        const next = all[all.indexOf(ui.opener) + 1];
        if (next) { e.preventDefault(); next.focus(); }
      }
    });
    doc.addEventListener('keydown', e => {
      if (e.key !== 'Tab' || e.shiftKey || !ui || !ui.isOpen() || e.target !== ui.opener) return;
      const f = inBox(); if (f.length) { e.preventDefault(); f[0].focus(); }
    }, true);
    ui = {
      opener: null,
      open(r, opener) { if (!host.pid()) return; ui.opener = opener || null; editing = null;
        if (bandEl.dataset.moved !== '1' && !doc.body.classList.contains('rp-left')) { const foot = doc.querySelector('.railfoot'), side = foot && foot.parentElement ? foot.parentElement.getBoundingClientRect() : null; bandEl.style.left = side && side.height > innerHeight / 2 ? Math.ceil(side.right) + 'px' : ''; }
        bandEl.classList.add('sg-on'); doc.body.classList.add('tband-open'); draw(r || host.current()); if (bandEl._clampPos) bandEl._clampPos(); box.value = ''; box.focus(); },
      shut, isOpen: () => bandEl.classList.contains('sg-on'),
    };
    return ui;
  }
  const open = (r, opener) => { if (ui) ui.open(r, opener); else openDrawer(r, opener); };
  const isOpen = () => (!!ui && ui.isOpen()) || !!(drawerEl && drawerEl.isConnected);

  /* ---- Always-available, non-shifting Trial Recorder & Notes drawer (Daniel, 13-14 Dec 2026) ---- */
  const LS_PREFIX = 'tally.feedback.v1.';
  const DRAWER_EMAIL = 'tallytrial@oscail.office';
  const MAX_EVENTS = 400;
  function ensureBack() {
    if (back) return;
    back = {
      get(id) {
        try { return JSON.parse(root.localStorage.getItem(LS_PREFIX + id) || 'null'); } catch { return null; }
      },
      put(id, o) {
        try { root.localStorage.setItem(LS_PREFIX + id, JSON.stringify(o)); } catch { /* private mode */ }
      },
    };
  }
  let lastScreen = 'data';
  let drawerEl = null;
  let recording = false;
  let recStartedAt = 0;
  let curPlace = 'Datasheet';
  let curPlaceSince = 0;
  let listenersBound = false;
  const events = [];          // { t, dt, kind, place, detail } — backend-only, privacy-safe (zero cell values)
  const dwell = new Map();    // place -> total ms
  const recentPlaces = [];    // { place, t } for back-and-forth hesitation detection
  const bounces = [];         // detected back-and-forth loops

  const activePid = () => (root.TallyProjects && root.TallyProjects.currentId && root.TallyProjects.currentId()) || '_session';
  const fmtElapsed = ms => {
    const s = Math.max(0, Math.round(ms / 1000));
    return pad(Math.floor(s / 60)) + ':' + pad(s % 60);
  };
  function currentPlaceLabel() {
    const doc = root.document;
    if (doc) {
      if (doc.querySelector('dialog.id-dlg[open]')) {
        const h = doc.querySelector('dialog.id-dlg[open] h2');
        const t = h ? h.textContent.trim() : '';
        return t || 'Identify my data';
      }
      if (doc.querySelector('dialog.sum-dlg[open]')) return 'Summary table';
      if (doc.querySelector('dialog.chk-dlg[open]')) return 'Study checklist';
      const openDlg = doc.querySelector('dialog[open]');
      if (openDlg) {
        const h = openDlg.querySelector('h1, h2, h3');
        const t = h ? h.textContent.replace(/\s+/g, ' ').trim().slice(0, 48) : '';
        if (t) return t;
      }
      const noteId = doc.getElementById('note') && doc.getElementById('note').dataset ? doc.getElementById('note').dataset.id : '';
      if (lastScreen === 'plan' && doc.body && doc.body.classList.contains('onquestions') && noteId && !noteId.startsWith('tally:')) {
        return 'Plan (' + noteId + ')';
      }
    }
    return SCREENS[lastScreen] || lastScreen || 'Datasheet';
  }
  function currentRef() {
    const doc = root.document;
    const noteId = doc && doc.getElementById('note') && doc.getElementById('note').dataset ? doc.getElementById('note').dataset.id : '';
    if (lastScreen === 'plan' && doc && doc.body && doc.body.classList.contains('onquestions') && noteId && /^[A-Za-z0-9_]{1,40}$/.test(noteId)) {
      return 'q:' + noteId;
    }
    return 'screen:' + (own(SCREENS, lastScreen) ? lastScreen : 'data');
  }
  function flushDwell(now) {
    if (!recording || !curPlace || !curPlaceSince) return;
    const delta = Math.max(0, now - curPlaceSince);
    dwell.set(curPlace, (dwell.get(curPlace) || 0) + delta);
    curPlaceSince = now;
  }
  function notePlaceTransition(place, now) {
    if (!place || place === curPlace) return false;
    flushDwell(now);
    curPlace = place;
    curPlaceSince = now;
    recentPlaces.push({ place, t: now });
    if (recentPlaces.length > 20) recentPlaces.shift();
    /* Detect back-and-forth hesitation: A -> B -> A within 60s */
    const n = recentPlaces.length;
    if (n >= 3 && recentPlaces[n - 1].place === recentPlaces[n - 3].place && recentPlaces[n - 1].place !== recentPlaces[n - 2].place && (now - recentPlaces[n - 3].t) <= 60000) {
      const msg = `${recentPlaces[n - 3].place} <-> ${recentPlaces[n - 2].place} at ${fmtElapsed(now - recStartedAt)}`;
      if (bounces[bounces.length - 1] !== msg) bounces.push(msg);
    }
    return true;
  }
  function logEvent(kind, detail, placeOverride) {
    if (!recording) return;
    const now = Date.now();
    const place = placeOverride || currentPlaceLabel();
    notePlaceTransition(place, now);
    if (events.length < MAX_EVENTS) {
      events.push({ t: now - recStartedAt, kind, place, detail: clean(detail, 120) });
    }
  }
  function safeClickLabel(el) {
    if (!el || !el.closest) return null;
    /* Privacy guard: NEVER log clicks inside spreadsheet grid cells, inputs, textareas, or feedback drawer itself */
    if (el.closest('.fb-drawer, #sheet, .gc, .gcell, input, textarea, select')) return null;
    const btn = el.closest('button, [role="button"], [role="tab"], [role="option"], a[href], .ans, .nv, .rb-big, .rb-sm, .idf-card, .idf-mpill, .idm-figcard, summary');
    if (!btn) return null;
    const parts = [];
    if (btn.dataset && btn.dataset.opt) parts.push('opt:' + btn.dataset.opt);
    else if (btn.dataset && btn.dataset.act) parts.push('act:' + btn.dataset.act);
    else if (btn.dataset && btn.dataset.packPick) parts.push('pack:' + btn.dataset.packPick);
    else if (btn.dataset && btn.dataset.goal) parts.push('goal:' + btn.dataset.goal);
    const txt = (btn.getAttribute('aria-label') || btn.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 64);
    if (txt) parts.push(txt);
    return parts.length ? parts.join(' | ') : null;
  }
  function bindRecListeners() {
    if (listenersBound || !root.document) return;
    listenersBound = true;
    root.document.addEventListener('click', e => {
      if (!recording) return;
      const lbl = safeClickLabel(e.target);
      if (lbl) logEvent('click', lbl);
      setTimeout(() => {
        if (recording) notePlaceTransition(currentPlaceLabel(), Date.now());
        if (drawerEl && drawerEl.isConnected && drawerEl._syncPlace) drawerEl._syncPlace();
      }, 60);
    }, true);
    if (root.addEventListener) {
      root.addEventListener('error', e => {
        if (recording && e && e.message) logEvent('error', String(e.message).slice(0, 120));
      });
    }
  }
  function startRecording() {
    bindRecListeners();
    if (!recording) {
      recording = true;
      const now = Date.now();
      if (!recStartedAt) recStartedAt = now;
      curPlace = currentPlaceLabel();
      curPlaceSince = now;
      if (!recentPlaces.length || recentPlaces[recentPlaces.length - 1].place !== curPlace) {
        recentPlaces.push({ place: curPlace, t: now });
      }
      logEvent('start', 'Trial recording started');
    }
    if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
  }
  function stopRecording() {
    if (!recording) return;
    flushDwell(Date.now());
    logEvent('stop', 'Trial recording paused');
    recording = false;
    if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
  }
  function trackScreen(v) {
    ensureBack();
    const key = own(SCREENS, v) ? v : (v === 'questions' ? 'plan' : 'data');
    const prev = lastScreen;
    lastScreen = key;
    see(activePid(), key);
    if (recording && prev !== key) logEvent('screen', (SCREENS[prev] || prev) + ' -> ' + (SCREENS[key] || key));
    if (drawerEl && drawerEl.isConnected && drawerEl._syncPlace) drawerEl._syncPlace();
  }
  function countFor(pid) {
    ensureBack();
    return load(pid || activePid()).items.length;
  }
  function buildReportText(pid) {
    pid = pid || activePid();
    const p = root.TallyProjects && root.TallyProjects.project ? root.TallyProjects.project() : null;
    const rec = load(pid);
    const qRun = root.TallyQuestions && root.TallyQuestions.state ? root.TallyQuestions.state(pid) : null;
    const tp = root.TrialPlayer;
    const qs = (qRun && tp && tp.flow && root.TRIAL_QUESTIONS && Array.isArray(root.TRIAL_QUESTIONS.screens))
      ? questionsOf(qRun, tp.flow(), root.TRIAL_QUESTIONS.screens, rec.items)
      : [];
    let out = fileText({
      version: root.TALLY_VERSION || '1.0',
      date: new Date().toISOString().slice(0, 16).replace('T', ' '),
      tests: testsOf(p),
      questions: qs,
      suggestions: rec.items,
    });
    /* Append backend trial activity log (clicks, screen dwell times, back-and-forth hesitation, errors — zero sheet data) */
    if (events.length || dwell.size) {
      flushDwell(Date.now());
      const extra = ['', '--- Trial activity log (no spreadsheet data) ---'];
      if (recStartedAt) extra.push('Session duration: ' + fmtElapsed(Date.now() - recStartedAt) + ' | Viewport: ' + (root.innerWidth || 0) + 'x' + (root.innerHeight || 0));
      if (p && p.plan && p.plan.sealed) extra.push('Sealed plan active: yes');
      if (dwell.size) {
        extra.push('', 'Time per screen:');
        for (const [pl, ms] of [...dwell.entries()].sort((a, b) => b[1] - a[1])) {
          extra.push('  ' + pl + ': ' + Math.round(ms / 1000) + 's');
        }
      }
      if (bounces.length) {
        extra.push('', 'Back-and-forth navigation detected:');
        for (const b of bounces) extra.push('  ' + b);
      }
      if (events.length) {
        extra.push('', 'Action timeline (' + events.length + ' events):');
        for (const ev of events) {
          extra.push(`  [${fmtElapsed(ev.t)}] ${ev.kind.toUpperCase()} (${ev.place}): ${ev.detail}`);
        }
      }
      out += extra.join('\n') + '\n';
    }
    return out;
  }
  function closeDrawer() {
    if (drawerEl) { drawerEl.remove(); drawerEl = null; }
  }
  function openDrawer(wantRef, opener) {
    ensureBack();
    const doc = root.document;
    if (!doc || !doc.body) return;
    if (drawerEl && drawerEl.isConnected) { closeDrawer(); return; }
    /* Opening Trial notes automatically activates green trial recording */
    if (!recording) startRecording();
    const pid = activePid();
    see(pid, lastScreen);
    let editing = null;
    const mk = (tag, cls, txt) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

    const box = mk('aside', 'fb-drawer');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', tr('Trial notes and feedback'));
    drawerEl = box;

    const head = mk('div', 'fb-hd');
    const titleWrap = mk('div', 'fb-htitle');
    const recBadge = mk('span', 'fb-recbadge');
    const syncRecBadge = () => {
      recBadge.className = 'fb-recbadge' + (recording ? ' on' : '');
      recBadge.textContent = recording ? tr('Recording active') : tr('Paused');
    };
    syncRecBadge();
    titleWrap.append(mk('b', '', tr('Trial notes')), recBadge);

    const recToggle = mk('button', 'fb-toggle', recording ? tr('Pause') : tr('Resume'));
    recToggle.type = 'button';
    recToggle.onclick = () => {
      if (recording) stopRecording(); else startRecording();
      syncRecBadge();
      recToggle.textContent = recording ? tr('Pause') : tr('Resume');
    };
    const collapseBtn = mk('button', 'fb-x fb-collapse', '\u25be');
    collapseBtn.type = 'button';
    collapseBtn.title = tr('Collapse panel (keeps recording active in background)');
    collapseBtn.setAttribute('aria-label', tr('Collapse panel (keeps recording active)'));
    collapseBtn.onclick = () => { closeDrawer(); if (opener && opener.isConnected) opener.focus(); };
    const hdActs = mk('div', 'fb-hdacts');
    hdActs.append(recToggle, collapseBtn);
    head.append(titleWrap, hdActs);

    /* Automatically shows the current visible screen/question (no manual dropdown needed) */
    const placeBar = mk('div', 'fb-place');
    const syncPlace = () => {
      placeBar.textContent = tr('Current screen: {s}', { s: currentPlaceLabel() });
    };
    syncPlace();
    box._syncPlace = syncPlace;

    const ta = mk('textarea', 'fb-ta');
    ta.placeholder = tr('Type what felt confusing, broken, or helpful on this screen...');
    ta.maxLength = MAX_TEXT;
    ta.rows = 3;

    const addBtn = mk('button', 'btn primary fb-add', tr('Save note'));
    addBtn.type = 'button';
    const status = mk('span', 'fb-status');
    status.setAttribute('aria-live', 'polite');

    const inputRow = mk('div', 'fb-addrow');
    inputRow.append(addBtn, status);

    const listWrap = mk('div', 'fb-list');
    const listHead = mk('div', 'fb-lhead');
    const listUl = mk('ul', 'fb-ul');
    listWrap.append(listHead, listUl);

    const foot = mk('div', 'fb-foot');
    const copyBtn = mk('button', 'btn', tr('Copy notes'));
    copyBtn.type = 'button';
    const dlBtn = mk('button', 'btn', tr('Download .txt'));
    dlBtn.type = 'button';
    const mailLink = mk('a', 'btn primary fb-mail', tr('Email'));
    foot.append(copyBtn, dlBtn, mailLink);

    const sendHint = mk('p', 'fb-send', tr('Email the downloaded .txt file or paste the copied notes to {addr}.', { addr: DRAWER_EMAIL }));
    const priv = mk('p', 'fb-priv', tr('Includes your notes, screens visited, clicks, and time per screen. Never includes spreadsheet data or cell values.'));

    box.append(head, placeBar, ta, inputRow, listWrap, foot, sendHint, priv);
    doc.body.append(box);

    const refreshRail = () => { if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail(); };
    const drawerMailto = (fname, txt) => 'mailto:' + DRAWER_EMAIL + '?subject=' + encodeURIComponent('Tally v1.0 trial notes') + '&body=' + encodeURIComponent(
      (txt.length <= 1500 ? txt : '') + '\n' + tr('Please attach the saved file {name}.', { name: fname }));

    function draw() {
      syncPlace();
      const rec = load(pid);
      const items = rec.items;
      listHead.textContent = items.length ? tr('Saved notes ({n})', { n: items.length }) : tr('No typed notes yet (clicks and screen times are still recorded).');
      listUl.replaceChildren(...items.map((it, i) => {
        const li = mk('li', 'fb-li');
        const scrName = it.ref.startsWith('screen:') ? (SCREENS[it.ref.slice(7)] || it.ref.slice(7)) : it.ref.replace(/^q:/, 'Plan: ');
        const rowBtn = mk('button', 'fb-item');
        rowBtn.type = 'button';
        rowBtn.append(mk('span', 'fb-tag', tr(scrName)), mk('span', 'fb-txt', it.text));
        rowBtn.onclick = () => { editing = i; ta.value = it.text; addBtn.textContent = tr('Update note'); ta.focus(); };
        const rmBtn = mk('button', 'fb-rm', '\u00d7');
        rmBtn.type = 'button';
        rmBtn.setAttribute('aria-label', tr('Remove note'));
        rmBtn.onclick = () => { remove(pid, i); editing = null; addBtn.textContent = tr('Save note'); draw(); refreshRail(); };
        li.append(rowBtn, rmBtn);
        return li;
      }));
      const txt = buildReportText(pid);
      const fname = fileName(new Date());
      mailLink.href = drawerMailto(fname, txt);
      const hasAnything = items.length > 0 || events.length > 0;
      copyBtn.disabled = !hasAnything;
      dlBtn.disabled = !hasAnything;
    }

    const submit = () => {
      if (!ta.value.trim()) return false;
      const targetRef = editing !== null && load(pid).items[editing] ? load(pid).items[editing].ref : (wantRef || currentRef());
      if (add(pid, targetRef, ta.value, editing === null ? undefined : editing)) {
        logEvent('note', 'Saved note on ' + currentPlaceLabel());
        ta.value = '';
        editing = null;
        addBtn.textContent = tr('Save note');
        status.textContent = tr('Saved.');
        draw();
        refreshRail();
        ta.focus();
        return true;
      }
      return false;
    };
    addBtn.onclick = submit;
    ta.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submit(); }
      if (e.key === 'Escape') { e.preventDefault(); closeDrawer(); if (opener && opener.isConnected) opener.focus(); }
    });
    copyBtn.onclick = () => {
      if (ta.value.trim()) submit();
      const txt = buildReportText(pid);
      if (root.TallyApp && root.TallyApp.copy) root.TallyApp.copy(txt);
      else if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) root.navigator.clipboard.writeText(txt).catch(() => {});
      status.textContent = tr('Copied to clipboard.');
    };
    dlBtn.onclick = () => {
      if (ta.value.trim()) submit();
      const txt = buildReportText(pid), fname = fileName(new Date());
      const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
      const u = URL.createObjectURL(blob), a = doc.createElement('a');
      a.href = u; a.download = fname; doc.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 4000);
      status.textContent = tr('Saved {name}', { name: fname });
    };
    draw();
    ta.focus();
  }

  root.TallySendBack = { use, ADDRESS, SCREENS, load, add, remove, see, mask, answerText, reached, questionsOf, fileText, fileName, mailto, testsOf, mount, open, isOpen, shut: () => { if (ui) ui.shut(); closeDrawer(); }, openDrawer, closeDrawer, trackScreen, countFor, isRecording: () => recording, startRecording, stopRecording, buildReportText };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TallySendBack;
})(typeof globalThis !== 'undefined' ? globalThis : this);
