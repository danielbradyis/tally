/* Tally question flow: the adapter between Tally's frame and the locked question engine (design key question-flow).
   The questions, their order, wording, branching and field packs are the session tester's own files
   (tools/session-tester/: questions.json, packs/, session.js, engine.js), packed unchanged by build.mjs; nothing here
   asks, words or orders a question. This file only
     - gives the engine the page it expects: #main inside the "questions" view, beside the left project list;
     - keeps the tester's trial-only parts (comment bar, Unclear and Confusing, Save results, Next anyway, the
       participant code, the usability scale) out of Tally: the engine looks for their elements when it starts, so
       they exist as stand-ins that are never shown;
     - starts the engine after its trial start screen, on the opening screen of the first part;
     - keeps one run per project (window.TRIAL_HOST: the engine's optional host calls), apart from the tester page;
     - asks the field ("What do you work with?", the shared field chooser) once per project, in Tally's words, before the first part;
     - opens a screen from a link: Tally.html#q=<screen id>&pack=<field pack id> (for checks and pictures).
   This script runs before the engine's, so its start-up step below runs before the engine reads its saved run.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const doc = root.document, title = doc.title;
  const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o || {}, k);
  const el = (tag, id, hidden) => { const e = doc.createElement(tag); if (id) e.id = id; if (hidden) e.hidden = true; return e; };

  /* The field packs are checked before the engine reads them (field.js, "The field pack format"): a pack that is
     broken is taken out and the plain neutral pack is always there, so no pack can stop the questions. */
  const NEUTRAL = 'neutral';
  if (root.TallyField && root.TallyField.guard) root.TallyField.guard();
  if (!root.TRIAL_PACKS || typeof root.TRIAL_PACKS !== 'object') root.TRIAL_PACKS = {};

  /* the engine's place in the page */
  const view = doc.getElementById('questions');
  if (!view) return;
  const tr = (t, v) => root.TALLY_T.tr(t, v);
  const pg = el('div'); pg.className = 'pg qf';
  const stepBar = el('div', 'qf-steps'); stepBar.className = 'qf-steps'; stepBar.setAttribute('aria-label', tr('Study plan progress'));
  const layout = el('div'); layout.className = 'qf-layout';
  const mainCol = el('div'); mainCol.className = 'qf-main';
  const transBar = el('div', 'qf-trans', true); transBar.className = 'qf-trans'; transBar.setAttribute('role', 'status');
  /* compact Study name input shown only on the opening screen (always visible in the top breadcrumb bar afterwards) */
  const nameRow = doc.createElement('label'); nameRow.className = 'qf-name';
  const nameText = doc.createElement('span'); nameText.textContent = root.TALLY_T.tr('Study name');
  const nameIn = doc.createElement('input'); nameIn.type = 'text'; nameIn.maxLength = 120;
  nameIn.addEventListener('change', () => {
    const P0 = root.TallyProjects, p = P0 && P0.project(), v = String(nameIn.value || '').replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 120);
    if (!p) return; if (!v) { nameIn.value = p.name; return; }
    p.name = v; p.title = v; P0.save(); if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
  });
  nameIn.addEventListener('keydown', e => { if (e.key === 'Enter') nameIn.blur(); });
  nameRow.append(nameText, nameIn);
  const showName = qid => {
    const P0 = root.TallyProjects, p = P0 && P0.project();
    nameIn.value = p ? p.name : '';
    const onFirst = !qid || qid === 'g_data' || qid === 'n_kind' || qid === 'pack';
    nameRow.hidden = !p || !onFirst;
  };
  mainCol.append(transBar, nameRow, el('div', 'main'));
  const guideCol = el('aside', 'qf-guide'); guideCol.className = 'qf-guide'; guideCol.setAttribute('aria-label', tr('Question guide'));
  layout.append(mainCol, guideCol);
  pg.append(stepBar, layout);
  /* stand-ins for the trial-only parts: never shown, never reachable by keyboard */
  const trial = el('div', 'qf-trial', true); trial.setAttribute('aria-hidden', 'true');
  /* the trial build shows the tester's own comment band (its markup, band.html, packed by build.mjs) as a compact panel at the bottom left of
     every screen, so the same engine code drives it; the normal page and version 1 (no window.TALLY_TRIAL) keep the hidden stand-ins (job trial-comment-move, 1 Dec 2026) */
  const band = root.TALLY_TRIAL === true && typeof root.TRIAL_BAND_HTML === 'string' && !!doc.body;
  const TRIAL_EMAIL = 'tallytrial@oscail.app';   // where the trialist is asked to send the copied text (confirmed by Daniel, 1 Dec 2026)
  const real = ['note', 'note-id', 'band-msg', 'mark-unclear', 'mark-confusing', 'save-res', 'restart', 'next-anyway'];
  for (const [tag, id] of [['div', 'secs'], ['textarea', 'note'], ['small', 'note-id'], ['p', 'band-msg'], ['button', 'mark-unclear'], ['button', 'mark-confusing'],
    ['button', 'save-res'], ['button', 'restart'], ['button', 'next-anyway'], ['div', 'exp'], ['textarea', 'exp-text'], ['button', 'exp-copy'], ['button', 'exp-close']]) {
    if (band && real.includes(id)) continue;
    const e = el(tag, id); if (tag === 'button') { e.type = 'button'; e.disabled = true; } e.tabIndex = -1; trial.appendChild(e);
  }
  view.replaceChildren(pg, trial);
  let bandEl = null;
  if (band) {
    const t = doc.createElement('template'); t.innerHTML = root.TRIAL_BAND_HTML; bandEl = t.content.firstElementChild;
    bandEl.classList.add('tband'); doc.body.classList.add('tband-on');
    const open = el('button', 'tband-more'); open.type = 'button'; open.setAttribute('aria-expanded', 'false'); open.setAttribute('aria-controls', 'band');
    const fold = () => { const o = !bandEl.classList.contains('open'); bandEl.classList.toggle('open', o); doc.body.classList.toggle('tband-open', o); open.setAttribute('aria-expanded', String(o)); open.textContent = tr(o ? 'Less' : 'More'); };
    open.textContent = tr('More'); open.onclick = fold;
    bandEl.querySelector('.band-note').appendChild(open);
    /* Copy all is the engine's own (TrialPlayer.copyAll); the band only gives it a button and says where to send what it copies */
    const go = bandEl.querySelector('.band-go'), copy = el('button', 'tband-copy'); copy.type = 'button'; copy.className = 'btn'; copy.textContent = tr('Copy all');
    copy.onclick = () => { if (TP() && TP().copyAll) TP().copyAll(); };
    go.insertBefore(copy, go.firstChild);
    const say = el('p', 'copy-msg'); say.className = 'soft small band-msg'; say.setAttribute('aria-live', 'polite');
    say.textContent = tr('Copy all, then email it to {address}. Your raw data have not been included, unless you choose to include them.').replace('{address}', TRIAL_EMAIL); go.after(say);
    doc.body.appendChild(bandEl);
    /* the suggestion window is this band in its other mode (job send-back): the Suggestion button under Attention opens it */
    if (root.TallySendBack) root.TallySendBack.mount(bandEl, {
      pid: () => pid(),
      reached() {
        const T = TP(), st = T && T.state && T.state(); if (!st || pid() !== held) return [];
        return root.TallySendBack.reached(T.flow(), st.history, st.at, st.answers, (root.TRIAL_QUESTIONS && root.TRIAL_QUESTIONS.screens) || [], st.pack);
      },
      fill: s => (TP() && TP().fill ? TP().fill(s) : s),
      current() {
        const T = TP(), st = T && T.state && T.state(), id = st && T.flow()[st.at];
        return lastV === 'questions' && id && this.reached().some(q => q.id === id) ? 'q:' + id : 'screen:' + lastV;
      },
    });
    /* floating and movable (9 Dec 2026; keyboard and default place, 10 Dec 2026): by default the box sits in the bottom corner on the side
       away from the docked panel (CSS: body.rp-left), in a strip kept free under every screen (--tband-h) so it hides no row or button;
       moved by its grip (dragged, or the arrow keys: 16 px, Shift 64 px; Home puts it back), always inside the window, the place kept */
    const POS_KEY = 'tally.tband.pos';
    /* the strip is the collapsed box's height: opened, the box grows up over the sheet beside the panel, never shrinking the screens */
    const room = () => { if (!bandEl.classList.contains('open') && !bandEl.classList.contains('sg-on')) doc.body.style.setProperty('--tband-h', bandEl.offsetHeight + 'px'); if (bandEl._clampPos) bandEl._clampPos(); };
    const placeBand = (x, y, save) => {
      const r = bandEl.getBoundingClientRect(), pad = 8;
      const w = r.width || 320, h = r.height || 80;
      const lx = Math.max(pad, Math.min(Math.max(pad, root.innerWidth - w - pad), Math.round(x)));
      const ty = Math.max(pad, Math.min(Math.max(pad, root.innerHeight - h - pad), Math.round(y)));
      bandEl.style.left = lx + 'px'; bandEl.style.top = ty + 'px'; bandEl.style.bottom = 'auto'; bandEl.style.right = 'auto';
      bandEl.dataset.moved = '1';
      if (save) { try { root.localStorage.setItem(POS_KEY, JSON.stringify({ left: lx, top: ty })); } catch { /* lasts this visit */ } }
    };
    bandEl._clampPos = () => {
      if (bandEl.dataset.moved !== '1') return;
      const lx = parseFloat(bandEl.style.left), ty = parseFloat(bandEl.style.top);
      if (Number.isFinite(lx) && Number.isFinite(ty)) placeBand(lx, ty, false);
    };
    const resetBand = () => {
      delete bandEl.dataset.moved; for (const k of ['left', 'top', 'bottom', 'right']) bandEl.style[k] = '';
      try { root.localStorage.removeItem(POS_KEY); } catch { /* nothing kept */ }
    };
    bandEl._resetPos = resetBand;
    try {
      const saved = JSON.parse(root.localStorage.getItem(POS_KEY) || 'null');
      if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) placeBand(saved.left, saved.top, false);
    } catch { /* default corner */ }
    if (root.ResizeObserver) new root.ResizeObserver(room).observe(bandEl); room();
    const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const wireDrag = (handle, before) => {
      if (!handle) return;
      handle.classList.add('tband-drag');
      const mv = doc.createElement('button'); mv.type = 'button'; mv.className = 'tband-move';
      mv.setAttribute('aria-label', tr('Move suggestion box')); mv.title = tr('Move suggestion box');
      const grip = doc.createElement('span'); grip.className = 'tband-grip'; grip.setAttribute('aria-hidden', 'true'); grip.textContent = '⋮⋮';
      mv.append(grip);
      handle.insertBefore(mv, before || handle.firstChild);
      mv.addEventListener('keydown', e => {
        const d = STEP[e.key];
        if (d) {
          e.preventDefault();
          const r = bandEl.getBoundingClientRect(), n = e.shiftKey ? 64 : 16;
          placeBand(r.left + d[0] * n, r.top + d[1] * n, true);
        } else if (e.key === 'Home') { e.preventDefault(); resetBand(); }
      });
      handle.addEventListener('pointerdown', e => {
        if (e.button !== 0 || (e.target.closest('button, select, input, textarea, a') && !e.target.closest('.tband-move'))) return;
        e.preventDefault();
        const rect = bandEl.getBoundingClientRect(), dx = e.clientX - rect.left, dy = e.clientY - rect.top;
        bandEl.classList.add('dragging');
        if (handle.setPointerCapture) try { handle.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        const move = ev => placeBand(ev.clientX - dx, ev.clientY - dy, false);
        const up = ev => {
          bandEl.classList.remove('dragging');
          handle.removeEventListener('pointermove', move);
          for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.removeEventListener(k, up);
          placeBand(ev.clientX - dx, ev.clientY - dy, true);
        };
        handle.addEventListener('pointermove', move);
        for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(k, up);
      });
    };
    /* the comment's heading row: the grip button beside the label, never inside it (the label names the comment box) */
    const note = bandEl.querySelector('.band-note'), noteH = note && note.querySelector('.band-h');
    if (noteH) { const hrow = doc.createElement('div'); hrow.className = 'tband-hrow'; note.insertBefore(hrow, noteH); hrow.append(noteH); wireDrag(hrow); }
    wireDrag(bandEl.querySelector('.sg-top'));
    root.addEventListener('resize', () => bandEl._clampPos());
    /* Esc in the comment band folds it when it is open (the suggestion mode has its own: send-back.js) */
    bandEl.addEventListener('keydown', e => { if (e.key === 'Escape' && bandEl.classList.contains('open') && !bandEl.classList.contains('sg-on')) { e.preventDefault(); fold(); open.focus(); } });
    const w = doc.createTreeWalker(bandEl, 4);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const v = n.nodeValue; if (v && v.trim()) { const u = tr(v); if (u !== v) n.nodeValue = u; } }
    for (const e of bandEl.querySelectorAll('[placeholder], [aria-label], [title]')) for (const k of ['placeholder', 'aria-label', 'title']) { const v = e.getAttribute(k); if (v) { const u = tr(v); if (u !== v) e.setAttribute(k, u); } }
  }

  const asked = () => new URLSearchParams(String(root.location.hash || '').replace(/^#/, ''));
  const P = () => root.TallyProjects, TP = () => root.TrialPlayer;

  /* ---- the run of each project, kept apart from every other project's and from the tester page ----
     localStorage "tally.questions.v1.p.<project id>" (internal name, never changes): the engine's own run record
     (answers, where the user is, the way back), without the trial's timing records. */
  const KEY = 'tally.questions.v1.p.';
  const blank = pack => ({ visits: [], pack: pack || null, at: 1 });
  let held = null;                                   // the project whose run the engine holds
  const askedOf = Object.create(null);               // project id -> the pack its run named, while the neutral pack stands in for it
  const pickedOf = Object.create(null);              // project id -> pack chosen after n_kind ("Which do you work with?")
  const suggOf = Object.create(null);                // project id -> the suggestions written (send-back.js), kept in the same record
  const ticksOf = Object.create(null);               // project id -> the fields ticked on its own field question (this project only; the chip names them)
  const advNotesOf = Object.create(null);            // project id -> advisor review notes ({ [qid]: text })
  const advReviewOf = Object.create(null);           // project id -> advisor review metadata ({ role, studyName, pendingIds, importedAt })
  const pid = () => (P() && P().currentId && P().project() ? P().currentId() : null);
  function read(id) {
    let o = null;
    try { o = JSON.parse((id in unstored ? unstored[id] : root.localStorage.getItem(KEY + id)) || 'null'); } catch { o = null; }
    if (!o || typeof o !== 'object' || !Array.isArray(o.visits)) o = blank(null);
    if (!(Number.isInteger(o.at) && o.at >= 1)) o.at = 1;           // never the trial's start screen
    /* a run whose pack this build does not have, or that was broken: the neutral words, and the pack it named is
       kept (`packAsked`, for TallyField.used); anything that is not a name is no pack */
    if (o.pack !== null && o.pack !== undefined && !own(root.TRIAL_PACKS, o.pack)) {
      if (typeof o.pack === 'string' && own(root.TRIAL_PACKS, NEUTRAL)) { o.packAsked = o.pack.slice(0, 40); o.pack = NEUTRAL; } else o.pack = null;
    }
    if (o.pack === NEUTRAL && typeof o.packAsked === 'string' && o.packAsked) askedOf[id] = o.packAsked.slice(0, 40); else { delete askedOf[id]; delete o.packAsked; }
    if (typeof o.packPicked === 'string' && o.packPicked) pickedOf[id] = o.packPicked.slice(0, 40); else { delete pickedOf[id]; delete o.packPicked; }
    if (Array.isArray(o.fields) && o.fields.length) { o.fields = o.fields.filter(v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v)).slice(0, 64); ticksOf[id] = o.fields.slice(); } else { delete ticksOf[id]; delete o.fields; }
    if (o.sugg && typeof o.sugg === 'object' && !Array.isArray(o.sugg)) suggOf[id] = o.sugg; else { delete suggOf[id]; delete o.sugg; }
    if (o.advisorNotes && typeof o.advisorNotes === 'object' && !Array.isArray(o.advisorNotes)) advNotesOf[id] = o.advisorNotes; else { delete advNotesOf[id]; delete o.advisorNotes; }
    if (o.advisorReview && typeof o.advisorReview === 'object' && !Array.isArray(o.advisorReview)) advReviewOf[id] = o.advisorReview; else { delete advReviewOf[id]; delete o.advisorReview; }
    o.file = root.TrialSession.fileName; o.participant = 'Tally';
    return o;
  }
  /* the untouched launch project (project.js draft) has its record here, not stored, until the person does something */
  const unstored = Object.create(null);
  function write(id, o) { if (!(!root.TallyProjects || !root.TallyProjects.draft || root.TallyProjects.draft.may(id))) { unstored[id] = JSON.stringify(o); return; } delete unstored[id]; try { root.localStorage.setItem(KEY + id, JSON.stringify(o)); } catch { /* private window or full: the run lasts this session */ } }
  const listeners = [];
  if (root.TallySendBack && band) root.TallySendBack.use({ get: id => { read(id); return suggOf[id] || null; }, put: (id, o) => { suggOf[id] = o; const r = read(id); r.sugg = o; write(id, r); } });
  const OUT = 'tally:';   // the comment key of a Tally screen outside the question flow
  const inPanel = () => { const m = doc.getElementById('main'); return !!(m && m.closest && m.closest('#rpanel')); };
  const planMode = () => !inPanel() && root.TALLY_FIELD_QUESTION !== true;
  const PLAN_SKIP = new Set([
    'open_s1', 'open_s2', 'open_s3', 'open_s4',
    'dash_s1', 'dash_s2', 'dash_s3',
    'o_unit', 'o_unitask',
    'o_limit', 'o_limit_big',
    'o_split',
    'o_summary', 'q_summary',
    'r_number',
    's_prep', 's_differ', 's_whenday', 's_settle',
    'r_look', 'r_best', 'r_look2', 'r_look2_no', 'r_register', 'r_ordered',
    'r3_reduce', 'r3_refine',
    'h_concept', 'h_age', 'h_form', 'h_seen',
  ]);
  root.TRIAL_HOST = {
    load() { held = pid(); return JSON.stringify(held ? read(held) : Object.assign(blank(null), { file: root.TrialSession.fileName, participant: 'Tally' })); },
    save(st) {   // Tally keeps no record of screen visits; the pack a run named stays on record while neutral stands in, and so do the project's own ticks
      if (!held) return; st.visits = st.visits.filter(v => v && v.comment);   // only the screens that carry a comment stay, so the engine's own Copy all and Save results hold them
      if (ticksOf[held]) st.fields = ticksOf[held].slice(); else delete st.fields;
      if (suggOf[held]) st.sugg = suggOf[held]; else delete st.sugg;
      if (advNotesOf[held] && Object.keys(advNotesOf[held]).length) st.advisorNotes = advNotesOf[held]; else delete st.advisorNotes;
      if (advReviewOf[held]) st.advisorReview = advReviewOf[held]; else delete st.advisorReview;
      if (st.pack === NEUTRAL && askedOf[held]) st.packAsked = askedOf[held]; else { delete st.packAsked; delete askedOf[held]; }
      if (pickedOf[held]) st.packPicked = pickedOf[held]; else delete st.packPicked;
      write(held, st);
    },
    shown(q, st) { words(); packScreen(st); renderFieldSide(st); renderProgressAndGuide(q, st); for (const f of listeners) f(q, st); },
    tr: t => tr(t),
    autoAdvance: () => root.TALLY_FIELD_QUESTION !== true,
    inlineUnits: () => planMode(),
    foldPower: () => planMode(),
    compactAbout: () => planMode(),
    pruneRedundant: () => planMode(),
    unsureFirst: () => false,
    richGiven: () => planMode(),
    /* the screens Tally never shows: the trial's first version of the 3Rs check (all three on one page), plus
       redundant/folded screens pruned in Plan mode (kept in #rpanel and legacy TALLY_FIELD_QUESTION page tests) */
    skip: id => {
      if (id === 'r3_one') return true;
      if (!planMode()) return false;
      if (PLAN_SKIP.has(id)) return true;
      if (id === 'o_line') {
        const T = TP(), s = T && T.state && T.state();
        if (s && s.pack === NEUTRAL && !(s.answers && s.answers.n_domain && s.answers.n_domain.id)) return true;
      }
      return false;
    },
    /* the answers the sheet contradicts (job no-guessing): the open project's sheet and its labels, read as result.js reads them */
    clash(facts) {
      const t = root.TallyApp && root.TallyApp.table && root.TallyApp.table(), H = root.TallyHandover;
      if (!t || !t.meta || !Array.isArray(t.cols) || !H || !H.clash) return [];
      return H.clash({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(t.meta), facts });
    },
    rows() {   // the tests run in this project, one row each, with the facts that name them; no data values are included
      const p = P() && P().project && P().project(); if (!p || !Array.isArray(p.runs)) return [];
      return p.runs.map(r => ({ screen: 'tally:run:' + r.test, section: 'Tally Stats', visit: 1, time: Date.parse(r.at) || Date.now(), active: 0, idle: 0, back: 0, next: 0, anyway: 0,
        answer: [`${r.name || r.test} (${r.test})`, `Tally ${root.TALLY_VERSION || ''}`, `engine ${(root.TallyEngine && root.TallyEngine.VERSION) || ''}`, `project ${p.name}`, `experiment ${p.title || p.name}`,
          ...(Number.isFinite(r.p) ? [`p ${r.p}`] : []), ...(r.dataSha ? [`data fingerprint ${r.dataSha}`] : [])].join('; '),
        changed: 'no', rage: 0, rageOn: '', tap: '', unclear: '', confusing: '', comment: '' }));
    },
  };

  /* ---- every visible word goes through Tally's tr() (office/i18n/README.md). The question texts pass through tr()
     as templates, before their {slots} are filled (the engine's fill, by TRIAL_HOST.tr); the engine's remaining
     words (button names, answer labels, placeholders) pass through it here, after each redraw. English is the source
     language, so today nothing changes on screen. ---- */
  function words() {
    const main = doc.getElementById('main'); if (!main) return;
    const w = doc.createTreeWalker(main, 4 /* text */);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.nodeValue; if (t && t.trim()) { const u = tr(t); if (u !== t) n.nodeValue = u; } }
    for (const e of main.querySelectorAll('[placeholder], [aria-label], [title]')) for (const k of ['placeholder', 'aria-label', 'title']) { const t = e.getAttribute(k); if (t) { const u = tr(t); if (u !== t) e.setAttribute(k, u); } }
  }

  /* ---- "What do you work with?": the field, asked once per project before the first part opens. The engine needs
     the field's words before it can draw any screen; its own chooser has trial wording, so Tally draws this one
     (Daniel, 22 Nov 2026). Nothing is chosen until the user chooses. ---- */
  const packHost = el('div', 'qf-pack', true); mainCol.appendChild(packHost);
  /* The field is the shared chooser (shared/field-chooser). With nothing ticked in the field window, or only a panel or domain (a migrated old group), it is
     the full two-level chooser, collapsed (the three domains and its search box), and "Something else"; with studies ticked there it is a short list of
     those and "Something else" (option "only"). It never lists the word lists as answers (Daniel, 30 Nov 2026, raw/2026-11-30-daniel-different-ways-to-sort-opus:
     "right-panel question that asks what field you work in lists the word lists as answers"). Ticks made here belong to this project only (the run keeps them,
     `fields`; the Labels bar's chip names them); the user's own are the field window's.
     The first tick this build has a word list for is the project's pack; with none, the plain words (the neutral pack). Skip, and Escape, give the plain words. */
  const KIND_PACKS = {
    animals: {
      q: 'Which animals do you work with?',
      packs: [
        ['mice', 'Mice', 'Cages, strains, diets, ages in weeks', /\b(mouse|mice|murine|c57|balb|cd-?1)\b/i],
        ['flies', 'Fruit flies', 'Vials, lines, ages in days', /\b(fly|flies|drosophila)\b/i],
        ['silkworms', 'Silkworms', 'Rearing boxes, instars, cocoons', /\b(silkworm|bombyx|cocoon|instar)\b/i],
        ['domain:ecology', 'Wildlife or field animals', 'Field sites, quadrats, counts and biomass', /\b(wild|ecolog|habitat|quadrat|transect|bird|fish)\b/i],
      ],
      other: 'Another animal',
    },
    people: {
      q: 'Which kind of study with people?',
      packs: [
        ['medicine', 'Patients and clinics', 'Patients, wards, clinical measures', /\b(patient|clinic|hospital|ward|clinical|blood pressure|trial)\b/i],
        ['psychology', 'Psychology experiment', 'Participants, testing sessions, scores', /\b(psych|participant|cognit|reaction)\b/i],
        ['education', 'School classes', 'Pupils, classes, scores', /\b(pupil|student|school|class|teach|exam)\b/i],
        ['sports', 'Sports science', 'Players, teams, performance', /\b(sport|athlete|player|team|sprint|muscle|caffeine)\b/i],
        ['domain:social', 'Social science, surveys or policy', 'Participants, sites, survey ratings and choices', /\b(social|survey|policy|community|vote|public)\b/i],
        ['domain:business', 'Business, customers or marketing', 'Customers, cohorts, revenue and conversion', /\b(business|econom|market|customer|price|sales|revenue|churn)\b/i],
      ],
      other: 'Another study with people',
    },
    plants: {
      auto: 'plants',
      q: 'Plants',
      packs: [
        ['plants', 'Plants', 'Pots, plots, growth and yield', /\b(plant|seed|leaf|crop|pot|soil|fertilis|arabidopsis|wheat)\b/i],
      ],
      other: 'Something else',
    },
    cells: {
      q: 'Which kind of cells or cultures?',
      packs: [
        ['cells', 'Cells in culture', 'Wells, plates, passages, viability and expression', /\b(cell|well|plate|culture|hela|qpcr|pcr|tissue)\b/i],
        ['domain:microbes', 'Microbes, bacteria or yeast', 'Plates, flasks, OD600, CFU counts', /\b(bacteri|microb|yeast|ecoli|e\.? coli|cfu|od600|agar|colony)\b/i],
      ],
      other: 'Other cells or tissue',
    },
    things: {
      q: 'Which area fits your study?',
      packs: [
        ['chemistry', 'Chemistry in the lab', 'Samples, batches, concentrations, pH and yield', /\b(chem|solvent|catalyst|molar|titrat|reagent)\b/i],
        ['physics', 'Physics experiments', 'Samples, batches, physical readings', /\b(physic|laser|voltage|resistance|optic|thermal)\b/i],
        ['silk-materials', 'Silk materials', 'Hydrogels, fibres, nanoparticles', /\b(silk|hydrogel|fibroin|nanoparticle|scaffold)\b/i],
        ['domain:engineering', 'Engineering or manufacturing', 'Parts, batches, strength, force and defects', /\b(engineer|manufactur|part|alloy|stress|torque|defect|weld)\b/i],
      ],
      other: 'Other things or materials',
    },
    else: {
      q: 'Which research area is closest to your study?',
      packs: [
        ['domain:business', 'Business, economics or marketing', 'Customers, cohorts, revenue and conversion', /\b(business|econom|market|customer|price|sales|revenue)\b/i],
        ['domain:social', 'Social science, surveys or policy', 'Participants, sites, survey scores and choices', /\b(social|survey|policy|public|sociolog)\b/i],
        ['domain:ecology', 'Ecology or fieldwork', 'Sites, quadrats, species counts and biomass', /\b(ecolog|field|quadrat|species|biodivers)\b/i],
        ['domain:engineering', 'Engineering or manufacturing', 'Parts, batches, strength and pass/fail', /\b(engineer|manufactur|industrial|machine)\b/i],
        ['domain:microbes', 'Microbes, bacteria or yeast', 'Plates, flasks, OD600 and CFU counts', /\b(microb|bacteri|yeast|fung)\b/i],
      ],
      other: 'Other study (plain words)',
    },
  };
  let picked = [];                                   // the ticks made on this screen, in the order ticked
  function packScreen(st) {
    const need = !!held && !st.pack;
    if (need) {
      doc.getElementById('main').hidden = true; packHost.hidden = false;
      const F = root.TallyField, C = root.OscailFieldChooser, N = root.TRIAL_PACKS[NEUTRAL];
      if (!F || !C) return;
      /* the field is no longer asked up front (Daniel, 8 Dec 2026): start in the first ticked field, else neutral and pick right after "What are you studying?" */
      /* TALLY_FIELD_QUESTION: set only by the older page tests that answer in a field's own words, before the page loads */
      if (root.TALLY_FIELD_QUESTION !== true) { const id = F.fields().map(i => F.packOf(i)).find(Boolean) || NEUTRAL; const o = read(held); o.pack = id; o.at = 1; write(held, o); doc.getElementById('main').hidden = false; packHost.hidden = true; TP().reopen(); return; }
      const mk = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
      const h = mk('h1', '', tr('What do you work with?')); h.id = 'qf-pack-h';
      const next = mk('button', 'btn primary', tr('Next')); next.type = 'button'; next.disabled = !picked.length;
      const skip = mk('button', 'btn', tr('Skip')); skip.type = 'button';
      const give = (ids, own) => { const id = ids.map(i => (i === NEUTRAL ? NEUTRAL : F.packOf(i))).find(Boolean) || NEUTRAL; if (!held) return; const o = read(held); o.pack = id; o.at = 1; if (own && ids.some(i => i !== NEUTRAL)) o.fields = ids.filter(i => i !== NEUTRAL); else delete o.fields; write(held, o); picked = []; TP().reopen(); };
      next.onclick = () => { if (picked.length) give(picked, !short); };
      skip.onclick = () => give([], false);
      const studies = F.fields().filter(i => (F.entry(i) || {}).kind === 'study'), short = studies.length > 0;   // a saved panel or domain alone (a migrated old group) is the full chooser
      const ch = C.create({ doc, tree: root.OSCAIL_FIELD_TREE, tr: root.TALLY_T.tr, ticked: picked, hasPack: F.packOf, single: short, only: short ? studies : null,
        neutral: N ? { id: NEUTRAL, name: N.name, note: N.field, pack: NEUTRAL } : null, onChange: t => { picked = t; next.disabled = !t.length; }, onEscape: () => give([], false) });
      const row = mk('div', 'row'); row.append(skip, mk('span', 'grow'), next);
      const box = mk('div', 'fade'); box.append(h, ch.el, row);
      packHost.replaceChildren(box);
      return;
    }
    /* Step A (14 Dec 2026): right after "What are you studying?" (n_kind), offer the matching built-in packs so Mice/Flies/Silkworms/Plants/Cells/etc. load their real words, units and housing instead of NEUTRAL placeholders */
    const nk = st && st.answers && st.answers.n_kind && st.answers.n_kind.id;
    const cfg = nk && own(KIND_PACKS, nk) ? KIND_PACKS[nk] : null;
    const fl = TP() && TP().flow ? TP().flow() : [];
    const nkAt = fl.indexOf('n_kind');
    const needKindPack = root.TALLY_FIELD_QUESTION !== true && !!held && st && st.pack === NEUTRAL && !pickedOf[held] && !!cfg && nkAt >= 0 && st.at > nkAt;
    doc.getElementById('main').hidden = needKindPack;
    packHost.hidden = !needKindPack;
    if (!needKindPack) { packHost.replaceChildren(); picked = []; return; }

    const mk = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const avail = cfg.packs.filter(([id]) => id.startsWith('domain:') || own(root.TRIAL_PACKS, id));
    const choosePack = id => {
      if (!held) return;
      const o = read(held);
      pickedOf[held] = id;
      o.packPicked = id;
      if (id.startsWith('domain:')) {
        const domId = id.slice(7);
        o.pack = NEUTRAL;
        o.answers = Object.assign({}, o.answers || {}, { n_domain: { id: domId } });
        if (nkAt >= 0) { o.at = nkAt + 1; o.history = [nkAt]; }
        write(held, o);
        doc.getElementById('main').hidden = false;
        packHost.hidden = true;
        packHost.replaceChildren();
        TP().reopen();
      } else if (id !== NEUTRAL && own(root.TRIAL_PACKS, id)) {
        o.pack = id;
        const keep = {};
        if (o.answers && o.answers.g_data) {
          keep.g_data = o.answers.g_data;
          /* Skip straight past g_data (and open_s1) so Tally never asks "Have you collected any results yet?" twice */
          const gdAt = fl.indexOf('g_data');
          o.at = gdAt >= 0 ? gdAt + 1 : 1;
          o.history = gdAt >= 0 ? [gdAt] : [];
        } else {
          o.at = 1;
          o.history = [];
        }
        o.answers = keep;
        write(held, o);
        doc.getElementById('main').hidden = false;
        packHost.hidden = true;
        packHost.replaceChildren();
        TP().reopen();
      } else {
        if (o.answers) delete o.answers.n_domain;
        write(held, o);
        doc.getElementById('main').hidden = false;
        packHost.hidden = true;
        packHost.replaceChildren();
        TP().reopen();
      }
    };
    if (cfg.auto && own(root.TRIAL_PACKS, cfg.auto)) { choosePack(cfg.auto); return; }
    /* Include any custom/loaded Field Patches matching this category so scaling to dozens of species stays clean */
    const curRun = held ? read(held) : null;
    const lockedId = curRun && curRun.pack && curRun.pack !== NEUTRAL ? curRun.pack : (curRun && curRun.answers && curRun.answers.n_domain ? 'domain:' + curRun.answers.n_domain.id : '');
    const baseIds = new Set(avail.map(([id]) => id));
    const allItems = avail.map(([id, label, note]) => ({ id, label: tr(label), note: note ? tr(note) : '', tags: ((FIELD_META[id] && FIELD_META[id].tags) || (id + ' ' + label + ' ' + note)).toLowerCase() }));
    for (const it of fieldCatalog()) {
      if (it.kind === 'patch' || baseIds.has(it.id)) continue;
      const pk = own(root.TRIAL_PACKS, it.id) ? root.TRIAL_PACKS[it.id] : null;
      const fitsKind = nk === 'animals' ? !!(pk && pk.features && pk.features.endpoint)
        : nk === 'people' ? !!(pk && pk.features && pk.features.consent)
        : nk === 'plants' ? /plant|crop|tree|seed|flora|ecolog/i.test(it.tags)
        : nk === 'cells' ? /cell|microb|bacter|yeast|culture|assay/i.test(it.tags)
        : true;
      if (fitsKind || it.isOwn) {
        baseIds.add(it.id);
        allItems.push({ id: it.id, label: tr(it.label), note: it.note ? tr(it.note) : '', tags: it.tags, isOwn: it.isOwn });
      }
    }

    const searchWrap = mk('div', 'pack-search-wrap');
    const searchIn = doc.createElement('input');
    searchIn.type = 'search';
    searchIn.className = 'in big pack-search';
    searchIn.id = 'qf-pack-search';
    searchIn.placeholder = nk === 'animals'
      ? tr('Type a species to filter (e.g. mice, flies, silkworms, zebrafish)...')
      : tr('Type a field or subject to filter...');
    searchIn.setAttribute('aria-label', tr('Search species or field'));
    searchIn.setAttribute('autocomplete', 'off');
    searchWrap.append(searchIn);

    const list = mk('div', 'answers');
    const renderFiltered = query => {
      const qTxt = String(query || '').trim().toLowerCase();
      let shown = !qTxt ? allItems : allItems.filter(it => it.label.toLowerCase().includes(qTxt) || it.note.toLowerCase().includes(qTxt) || it.tags.includes(qTxt));
      if (qTxt && !shown.length) {
        /* Also search across ALL loaded packs if user typed another species/field */
        shown = fieldCatalog().filter(it => it.kind !== 'patch' && (it.label.toLowerCase().includes(qTxt) || (it.note || '').toLowerCase().includes(qTxt) || (it.tags || '').includes(qTxt))).slice(0, 8)
          .map(it => ({ id: it.id, label: tr(it.label), note: it.note ? tr(it.note) : '', tags: it.tags || '' }));
      }
      const nodes = [];
      for (const it of shown) {
        const isLocked = lockedId && it.id === lockedId;
        const btn = mk('div', 'ans' + (isLocked ? ' on pack-locked' : ''));
        btn.setAttribute('role', 'button'); btn.tabIndex = 0; btn.dataset.packPick = it.id;
        const topRow = mk('span', 'pack-top');
        const lbl = doc.createElement('span'); lbl.textContent = it.label;
        topRow.append(lbl);
        if (isLocked) topRow.append(mk('span', 'pack-lock-tag', tr('Locked in')));
        btn.append(topRow);
        if (it.note) btn.append(mk('span', 'onote', it.note));
        btn.onclick = () => choosePack(it.id);
        btn.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choosePack(it.id); } };
        nodes.push(btn);
      }
      const typedNice = String(query || '').trim();
      const buildOwn = mk('div', 'ans ans-build');
      buildOwn.setAttribute('role', 'button'); buildOwn.tabIndex = 0; buildOwn.dataset.packBuild = nk || 'else';
      buildOwn.append(
        doc.createTextNode(typedNice ? tr('+ Create a custom Field Patch for "{name}"', { name: typedNice }) : tr('+ Create a custom Field Patch for my species or field')),
        mk('span', 'onote', tr('A Field Patch is a reusable word list for your species or field (housing, life stages, typical measures and units) that tailors every screen and can be shared with colleagues.')));
      const openNew = () => openFieldPatchBuilder({ kind: nk || 'else', fromPlan: typedNice ? { name: typedNice.charAt(0).toUpperCase() + typedNice.slice(1) } : null });
      buildOwn.onclick = openNew;
      buildOwn.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openNew(); } };
      nodes.push(buildOwn);

      const oth = mk('div', 'ans');
      oth.setAttribute('role', 'button'); oth.tabIndex = 0; oth.dataset.packPick = NEUTRAL;
      oth.append(
        doc.createTextNode(tr(cfg.other + ' (use general wording)')),
        mk('span', 'onote', tr('Skip species setup for now and use plain general words (like subject and container). You can still enter your own measures and units, and save your setup later.')));
      oth.onclick = () => choosePack(NEUTRAL);
      oth.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choosePack(NEUTRAL); } };
      nodes.push(oth);
      list.replaceChildren(...nodes);
    };
    searchIn.addEventListener('input', () => renderFiltered(searchIn.value));
    searchIn.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const first = list.querySelector('[data-pack-pick]:not([data-pack-pick="' + NEUTRAL + '"])');
        if (first) { e.preventDefault(); first.click(); }
      }
    });
    renderFiltered('');

    const back = mk('button', 'btn ghost', tr('Back')); back.type = 'button';
    back.onclick = () => {
      if (!held) return;
      const o = read(held);
      if (o.answers) delete o.answers.n_kind;
      o.at = nkAt;
      write(held, o);
      doc.getElementById('main').hidden = false;
      packHost.hidden = true;
      packHost.replaceChildren();
      TP().reopen();
    };
    const row = mk('div', 'row');
    row.append(back);
    const bodyDiv = mk('div', 'qbody');
    bodyDiv.append(
      mk('h1', '', tr(cfg.q)),
      mk('p', 'soft qlead', nk === 'animals'
        ? tr('Picking your species tailors the wording, units, and housing rules to your work. The underlying statistics stay the same.')
        : tr('Picking your field tailors the wording, common measures, and units to your work. The underlying statistics stay the same.')),
      searchWrap,
      list);
    const footDiv = mk('div', 'qfoot');
    footDiv.append(row);
    const box = mk('div', 'fade');
    box.append(bodyDiv, footDiv);
    packHost.replaceChildren(box);
    showName('pack');
    renderProgressAndGuide({ id: 'pack', section: 's1', type: 'choice' }, st);
    setTimeout(() => { if (searchIn.isConnected) searchIn.focus(); }, 0);
  }

  /* ---- Right-side Field & Tally Patches predictive search + primary/secondary icon chips ---- */
  const FIELD_ICONS = {
    animal: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7.5" cy="9" r="2"/><circle cx="12" cy="7" r="2"/><circle cx="16.5" cy="9" r="2"/><path d="M7.2 15.6c0-2.4 2.1-4.1 4.8-4.1s4.8 1.7 4.8 4.1c0 1.7-1.4 2.9-3.2 2.9h-3.2c-1.8 0-3.2-1.2-3.2-2.9z"/></svg>',
    person: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.2"/><path d="M5.5 19c.6-3.4 3.2-5.2 6.5-5.2s5.9 1.8 6.5 5.2"/></svg>',
    plant: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V10"/><path d="M12 13c-4.2 0-6.8-2.6-6.8-6.8 4.2 0 6.8 2.6 6.8 6.8z"/><path d="M12 11c4 0 6.5-2.4 6.5-6.5-4 0-6.5 2.4-6.5 6.5z"/></svg>',
    cell: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/><circle cx="16.2" cy="8.8" r="1"/></svg>',
    chem: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 4h5M10.5 4v5.2L5.6 18a1.6 1.6 0 0 0 1.4 2.4h10a1.6 1.6 0 0 0 1.4-2.4l-4.9-8.8V4"/><path d="M8 14.5h8"/></svg>',
    phys: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(35 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-35 12 12)"/></svg>',
    chart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5h16"/><rect x="6" y="12" width="3" height="7.5" rx=".6"/><rect x="10.8" y="8.5" width="3" height="11" rx=".6"/><rect x="15.6" y="5.5" width="3" height="14" rx=".6"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 4.2v2.1M12 17.7v2.1M4.2 12h2.1M17.7 12h2.1M6.5 6.5l1.5 1.5M16 16l1.5 1.5M17.5 6.5L16 8M8 16l-1.5 1.5"/></svg>',
    patch: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 4a2.2 2.2 0 1 1 4.4 0h3.6a1.5 1.5 0 0 1 1.5 1.5v3.6a2.2 2.2 0 1 1 0 4.4v3.6a1.5 1.5 0 0 1-1.5 1.5h-4.1a2.2 2.2 0 1 0-4.4 0H5.5A1.5 1.5 0 0 1 4 17.1v-3.6a2.2 2.2 0 1 0 0-4.4V5.5A1.5 1.5 0 0 1 5.5 4h4z"/></svg>',
  };
  const FIELD_META = {
    mice: { label: 'Mice', note: 'Cages, strains, diets, body weight', icon: 'animal', tags: 'mouse mice murine rodent c57 balb animal in vivo' },
    flies: { label: 'Fruit flies', note: 'Vials, lines, ages in days', icon: 'animal', tags: 'fly flies drosophila insect vial animal' },
    silkworms: { label: 'Silkworms', note: 'Rearing boxes, instars, cocoons', icon: 'animal', tags: 'silkworm bombyx mori cocoon instar larva animal' },
    cells: { label: 'Cells in culture', note: 'Wells, plates, passages, viability', icon: 'cell', tags: 'cell culture hela well plate passage viability qpcr assay in vitro' },
    plants: { label: 'Plants', note: 'Pots, plots, growth and yield', icon: 'plant', tags: 'plant crop seed leaf pot soil fertiliser arabidopsis wheat agriculture' },
    medicine: { label: 'Medicine and clinics', note: 'Patients, wards, clinical outcomes', icon: 'person', tags: 'medicine clinical patient hospital ward blood pressure trial health' },
    psychology: { label: 'Psychology', note: 'Participants, sessions, scores', icon: 'person', tags: 'psychology cognitive reaction time participant survey behaviour' },
    education: { label: 'Education', note: 'Pupils, classes, test scores', icon: 'person', tags: 'education school pupil student class teacher exam learning' },
    sports: { label: 'Sports science', note: 'Players, teams, performance', icon: 'person', tags: 'sport athlete player team sprint strength caffeine exercise' },
    chemistry: { label: 'Chemistry', note: 'Samples, batches, concentrations, pH', icon: 'chem', tags: 'chemistry solvent catalyst molar titration reagent synthesis yield ph' },
    physics: { label: 'Physics', note: 'Samples, batches, physical readings', icon: 'phys', tags: 'physics laser voltage resistance optic thermal spectrum measurement' },
    'silk-materials': { label: 'Silk materials', note: 'Hydrogels, fibres, nanoparticles', icon: 'chem', tags: 'silk fibroin hydrogel fibre nanoparticle scaffold biomaterial' },
    'domain:business': { label: 'Business and economics', note: 'Customers, cohorts, revenue, conversion', icon: 'chart', tags: 'business economics marketing customer price sales revenue churn ab test' },
    'domain:social': { label: 'Social science and policy', note: 'Participants, sites, surveys, ratings', icon: 'chart', tags: 'social science survey policy public community sociology governance' },
    'domain:engineering': { label: 'Engineering and manufacturing', note: 'Parts, batches, strength, defects', icon: 'gear', tags: 'engineering manufacturing industrial part alloy stress torque weld quality' },
    'domain:ecology': { label: 'Ecology and fieldwork', note: 'Sites, quadrats, counts, biomass', icon: 'plant', tags: 'ecology fieldwork wildlife habitat quadrat transect species biodiversity' },
    'domain:microbes': { label: 'Microbes and cultures', note: 'Plates, flasks, OD600, CFU counts', icon: 'cell', tags: 'microbes bacteria yeast ecoli colony cfu od600 microbiology agar' },
  };
  function fieldCatalog() {
    const out = [], seen = new Set();
    const ownIds = new Set(root.TallyField && typeof root.TallyField.own === 'function' ? root.TallyField.own().map(f => f.id) : []);
    const pushItem = it => {
      if (!it || !it.id || seen.has(it.id)) return;
      seen.add(it.id);
      out.push(it);
    };
    /* 1. Live installed Tally Patches and user-created Field Patches first so new/updated patches appear immediately */
    if (root.TallyPatches && typeof root.TallyPatches.list === 'function') {
      for (const a of root.TallyPatches.list()) {
        const isFieldPatch = a.kind === 'field' && own(root.TRIAL_PACKS, a.id);
        const pk = isFieldPatch ? root.TRIAL_PACKS[a.id] : null;
        pushItem({
          id: isFieldPatch ? a.id : 'patch:' + a.id,
          patchId: a.id,
          label: a.name || a.id,
          note: isFieldPatch ? ((pk && pk.field) || tr('My Field Patch')) : ((a.kindLabel || tr('Tally Patch')) + (a.version ? ' v' + a.version : '')),
          icon: isFieldPatch ? ((pk && pk.features && pk.features.endpoint) ? 'animal' : (pk && pk.features && pk.features.consent) ? 'person' : 'patch') : 'patch',
          kind: isFieldPatch ? 'pack' : 'patch',
          isOwn: isFieldPatch && ownIds.has(a.id),
          badge: isFieldPatch ? tr('My Field Patch') : tr('Tally Patch'),
          tags: [a.name, a.id, pk && pk.field, pk && pk.words && pk.words.subjects, a.kindLabel, 'patch', 'custom'].filter(Boolean).join(' ').toLowerCase(),
        });
      }
    }
    /* 2. All built-in Field Patches currently loaded in TRIAL_PACKS */
    for (const [id, pk] of Object.entries(root.TRIAL_PACKS || {})) {
      if (id === NEUTRAL || !pk || typeof pk !== 'object') continue;
      const m = FIELD_META[id];
      const isOwn = ownIds.has(id);
      pushItem({
        id,
        label: (m && m.label) || pk.name || id,
        note: (m && m.note) || pk.field || '',
        icon: (m && m.icon) || 'patch',
        kind: 'pack',
        isOwn,
        badge: isOwn ? tr('My Field Patch') : tr('Field Patch'),
        tags: ((m && m.tags) || [pk.name, pk.field, pk.words && pk.words.subjects, id].filter(Boolean).join(' ')).toLowerCase(),
      });
    }
    /* 3. Built-in runtime Field Patches (same clean "Field Patch" badge so users never see internal storage details) */
    for (const [id, m] of Object.entries(FIELD_META)) {
      if (!id.startsWith('domain:')) continue;
      pushItem({
        id,
        label: m.label,
        note: m.note,
        icon: m.icon,
        kind: 'domain',
        isOwn: false,
        badge: tr('Field Patch'),
        tags: m.tags.toLowerCase(),
      });
    }
    return out;
  }
  function searchFields(query) {
    const all = fieldCatalog().filter(x => x.kind !== 'patch');
    const q = String(query || '').trim().toLowerCase();
    if (!q) return all.slice(0, 8);
    const scored = [];
    for (const it of all) {
      const lab = it.label.toLowerCase(), nt = it.note.toLowerCase(), tg = it.tags;
      let sc = 0;
      if (lab === q || it.id.toLowerCase() === q) sc = 100;
      else if (lab.startsWith(q)) sc = 80;
      else if (lab.split(/\s+/).some(w => w.startsWith(q))) sc = 65;
      else if (tg.split(/\s+/).some(w => w.startsWith(q))) sc = 50;
      else if (lab.includes(q) || nt.includes(q) || tg.includes(q)) sc = 30;
      if (sc > 0) {
        if (it.isOwn) sc += 5;
        scored.push([sc, it]);
      }
    }
    scored.sort((a, b) => b[0] - a[0] || a[1].label.localeCompare(b[1].label));
    return scored.slice(0, 8).map(x => x[1]);
  }
  function activeFieldId(st) {
    if (!st) return null;
    if (st.pack && st.pack !== NEUTRAL && own(root.TRIAL_PACKS, st.pack)) return st.pack;
    const dom = st.answers && st.answers.n_domain && st.answers.n_domain.id;
    return dom ? 'domain:' + dom : null;
  }
  function loadedPatches(st) {
    const cat = fieldCatalog(), byId = new Map(cat.map(x => [x.id, x]));
    const raw = st && st.answers && Array.isArray(st.answers.n_patches) ? st.answers.n_patches : [];
    const out = [], seen = new Set();
    const addEntry = id => {
      if (!id || seen.has(id) || !byId.has(id)) return;
      seen.add(id);
      out.push(byId.get(id));
    };
    const act = activeFieldId(st);
    for (const x of raw) addEntry(typeof x === 'string' ? x : x && x.id);
    if (act && !seen.has(act)) {
      const it = byId.get(act);
      if (it) { seen.add(act); out.unshift(it); }
    }
    return out;
  }
  function saveLoadedPatches(o, list) {
    o.answers = Object.assign({}, o.answers || {});
    if (list.length) o.answers.n_patches = list.map(x => ({ id: x.id, name: x.label, kind: x.kind }));
    else delete o.answers.n_patches;
  }
  function activateFieldPrimary(id, listOverride) {
    if (!held) return;
    const o = read(held), cat = fieldCatalog(), byId = new Map(cat.map(x => [x.id, x]));
    const item = byId.get(id); if (!item) return;
    const fl = TP() && TP().flow ? TP().flow() : [];
    const nkAt = fl.indexOf('n_kind'), gdAt = fl.indexOf('g_data');
    const curList = listOverride || loadedPatches(o);
    const nextList = [item].concat(curList.filter(x => x.id !== item.id));
    saveLoadedPatches(o, nextList);
    if (item.kind === 'domain') {
      const domId = item.id.slice(7);
      o.pack = NEUTRAL;
      o.packPicked = item.id; pickedOf[held] = item.id;
      o.answers.n_domain = { id: domId };
      if (nkAt >= 0 && o.at <= nkAt) { o.at = nkAt + 1; o.history = gdAt >= 0 ? [gdAt] : []; }
    } else if (item.kind === 'pack' && own(root.TRIAL_PACKS, item.id)) {
      const prevPack = o.pack;
      o.pack = item.id;
      o.packPicked = item.id; pickedOf[held] = item.id;
      delete o.answers.n_domain;
      const beforeQuestions = !prevPack || prevPack === NEUTRAL && nkAt >= 0 && o.at <= nkAt + 1;
      if (beforeQuestions) {
        const keep = { n_patches: o.answers.n_patches };
        if (o.answers.g_data) {
          keep.g_data = o.answers.g_data;
          o.at = gdAt >= 0 ? gdAt + 1 : 1;
          o.history = gdAt >= 0 ? [gdAt] : [];
        } else {
          o.at = 1; o.history = [];
        }
        o.answers = keep;
      }
    }
    write(held, o);
    doc.getElementById('main').hidden = false;
    packHost.hidden = true; packHost.replaceChildren();
    if (TP() && TP().reopen) TP().reopen();
  }
  function pickFieldPatch(item) {
    if (!held || !item) return;
    const o = read(held), cur = loadedPatches(o);
    if (cur.some(x => x.id === item.id)) { renderFieldSide(o, tr('"{name}" is already loaded.', { name: item.label })); return; }
    if (!cur.length) {
      if (item.kind === 'patch') {
        saveLoadedPatches(o, [item]); write(held, o);
        const live = TP() && TP().state && TP().state();
        if (live) { live.answers.n_patches = o.answers.n_patches; root.TRIAL_HOST.save(live); }
        renderFieldSide(o, tr('Loaded "{name}" as your primary patch.', { name: item.label }));
      } else {
        activateFieldPrimary(item.id, [item]);
      }
      return;
    }
    const nextList = cur.concat([item]);
    saveLoadedPatches(o, nextList);
    write(held, o);
    const live = TP() && TP().state && TP().state();
    if (live) { live.answers.n_patches = o.answers.n_patches; root.TRIAL_HOST.save(live); }
    renderFieldSide(o, tr('Added "{name}" as a secondary patch.', { name: item.label }));
  }
  function removeFieldPatch(id) {
    if (!held) return;
    const o = read(held), cur = loadedPatches(o);
    const idx = cur.findIndex(x => x.id === id); if (idx < 0) return;
    const rest = cur.filter(x => x.id !== id);
    if (idx === 0) {
      const nextPrim = rest.find(x => x.kind === 'pack' || x.kind === 'domain');
      if (nextPrim) { activateFieldPrimary(nextPrim.id, rest); return; }
      saveLoadedPatches(o, rest);
      o.pack = NEUTRAL; delete o.packPicked; delete pickedOf[held];
      if (o.answers) delete o.answers.n_domain;
      write(held, o);
      if (TP() && TP().reopen) TP().reopen();
      return;
    }
    saveLoadedPatches(o, rest); write(held, o);
    const live = TP() && TP().state && TP().state();
    if (live) { live.answers.n_patches = o.answers.n_patches; root.TRIAL_HOST.save(live); }
    renderFieldSide(o);
  }

  /* ---- Field Patch builder & 1-document-per-species template (valid Format 1 packs via TallyField.ownAdd) ---- */
  function slugId(name) {
    let s = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
    if (!s || !/^[a-z]/.test(s)) s = 'fp-' + (s || 'custom');
    const F = root.TallyField, taken = new Set(['neutral', 'own', 'own-lists']);
    const ownSet = new Set(F && typeof F.own === 'function' ? F.own().map(x => x.id) : []);
    for (const k of Object.keys(root.TRIAL_PACKS || {})) if (!ownSet.has(k)) taken.add(k);
    if (taken.has(s)) s = (s.slice(0, 26) + '-patch');
    return s;
  }
  function pluralWord(w) {
    const s = String(w || '').trim();
    if (!s) return '';
    if (/(s|x|z|ch|sh)$/i.test(s)) return s + 'es';
    if (/[^aeiou]y$/i.test(s)) return s.slice(0, -1) + 'ies';
    return s + 's';
  }
  function parseMeasuresText(raw) {
    const items = String(raw || '').split(/[\n,;]+/).map(x => x.trim()).filter(Boolean).slice(0, 20);
    const out = [], seen = new Set();
    items.forEach((entry, i) => {
      const m = /^(.*?)\s*\(([^()]{1,24})\)\s*$/.exec(entry);
      const label = (m ? m[1] : entry).trim().slice(0, 80);
      const unit = m ? m[2].trim().slice(0, 24) : '';
      if (!label) return;
      let id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || ('m' + i);
      if (seen.has(id)) id = id.slice(0, 20) + '_' + i;
      seen.add(id);
      const low = label.toLowerCase();
      let kind = 'number';
      if (/\b(survival|time to|lifespan|longevity|germination time)\b/.test(low)) kind = 'time';
      else if (/\b(count|number of|eggs|colonies|offspring|defects)\b/.test(low)) kind = 'count';
      else if (/\b(yes|no|present|absent|pass|fail|survived|conversion)\b/.test(low)) kind = 'yesno';
      else if (/\b(score|rating|grade|index|likert)\b/.test(low)) kind = 'score';
      const rec = { id, label, kind };
      if (unit && !['yesno', 'category'].includes(kind)) rec.unit = unit;
      if (kind === 'time') rec.event = 'reaches the event';
      out.push(rec);
    });
    if (!out.length) {
      out.push({ id: 'primary', label: 'Main measurement', kind: 'number', unit: 'units' });
      out.push({ id: 'count', label: 'Count', kind: 'count' });
      out.push({ id: 'yesno', label: 'Yes or no outcome', kind: 'yesno' });
    }
    return out;
  }
  function buildFieldPatchObject(cfg) {
    const cleanLine = (v, fb, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max || 120) || fb;
    const name = cleanLine(cfg.name, 'My custom field', 80);
    const id = cfg.id && /^[a-z][a-z0-9-]{0,39}$/.test(cfg.id) ? cfg.id : slugId(name);
    const isSpecies = cfg.category === 'species';
    const isHuman = cfg.category === 'human';
    const subj = cleanLine(cfg.subject, isHuman ? 'participant' : isSpecies ? 'organism' : 'sample', 40);
    const subjs = cleanLine(cfg.subjects, pluralWord(subj), 40);
    const hasHolder = !cfg.noHolder && !!cleanLine(cfg.holder, '', 40);
    const holder = hasHolder ? cleanLine(cfg.holder, 'container', 40) : 'container';
    const holders = hasHolder ? cleanLine(cfg.holders, pluralWord(holder), 40) : 'containers';
    const place = cleanLine(cfg.place, isHuman ? 'site' : 'room', 40);
    const places = cleanLine(cfg.places, pluralWord(place), 40);
    const repro = cfg.reproduction || (isSpecies ? 'sexual' : 'none');
    const sexes = isHuman ? !!cfg.sexes : isSpecies ? (repro === 'sexual' || repro === 'both') : !!cfg.sexes;
    const origin = cleanLine(cfg.origin, isSpecies ? (repro === 'asexual' ? 'clone' : 'clutch') : '', 40);
    const origins = origin ? cleanLine(cfg.origins, pluralWord(origin), 40) : '';
    const stages = String(cfg.stages || '').split(/[\n,;]+/).map(x => cleanLine(x, '', 60)).filter(Boolean).slice(0, 20);
    const treatments = String(cfg.treatments || '').split(/[\n,;]+/).map(x => cleanLine(x, '', 80)).filter(Boolean).slice(0, 12);
    const reproNote = isSpecies ? {
      sexual: 'Sexual reproduction (separate sexes)',
      hermaphrodite: 'Sexual reproduction (hermaphrodite)',
      asexual: 'Asexual or clonal reproduction',
      both: 'Both sexual and asexual reproduction',
    }[repro] || '' : '';
    const fieldLine = [
      cleanLine(cfg.sciName, '', 80),
      reproNote,
      stages.length ? 'Stages: ' + stages.slice(0, 5).join(', ') : '',
    ].filter(Boolean).join(' | ').slice(0, 180) || (isSpecies ? 'Custom species Field Patch' : isHuman ? 'Human study Field Patch' : 'Custom Field Patch');

    const words = {
      subject: subj,
      subjects: subjs,
      holder,
      holders,
      place,
      places,
      sample_eg: isSpecies ? 'a tissue or biological sample' : 'a subsample',
      pick_bias: 'the most promising-looking ' + subjs,
      same_conditions: 'temperature, light, and timing',
      drop_word: isHuman ? 'drop out' : isSpecies ? 'die or be removed' : 'be spoiled or discarded',
      lost_item: 'sample',
    };
    if (origin) { words.origin = origin; words.origins = origins; }
    if (stages.length) {
      words.line = 'Life stage or strain';
      words.line_one = 'life stage';
      words.line_all = 'the life stages';
      words.line_each = 'in each life stage';
      words.line_q = 'Which life stage or strain of ' + subjs + '?';
      words.line_examples = stages.slice(0, 6).join(', ');
    } else {
      words.line = isSpecies ? 'Strain or line' : 'Type or grade';
      words.line_one = isSpecies ? 'strain' : 'type';
      words.line_all = isSpecies ? 'the strains' : 'the types';
      words.line_each = isSpecies ? 'in each strain' : 'in each type';
      words.line_q = isSpecies ? ('Which strain or line of ' + subjs + '?') : ('Which type of ' + subjs + '?');
    }

    const features = {
      sexes: !!sexes,
      housing: hasHolder ? 'choice' : 'none',
      social: false,
      origin: !!origin,
      age: isSpecies || isHuman,
      reuse: false,
      crossover: !!cfg.crossover,
      endpoint: !!cfg.endpoint,
      consent: isHuman,
      length: true,
    };
    if (sexes && cfg.sexesApart) features.sexes_apart = true;

    const measures = parseMeasuresText(cfg.measures);
    const given_forms = treatments.length
      ? treatments.map((t, i) => ({
        id: 't' + i,
        label: t,
        reach: hasHolder,
        usual: ['Untreated control', 'Vehicle or standard comparator', 'Something else (type it)', "Don't know yet"],
      }))
      : [
        { id: 'treat', label: 'A treatment, compound, or diet change', reach: hasHolder, usual: ['Untreated control', 'Same carrier without it', 'Something else (type it)', "Don't know yet"] },
        { id: 'cond', label: 'A different environmental or study condition', usual: ['Standard condition', 'Something else (type it)', "Don't know yet"] },
      ];

    const pack = {
      format: 1,
      version: 1,
      id,
      name,
      field: fieldLine,
      words,
      features,
      measures,
      given_forms,
      default_per_holder: 4,
      large_n: 200,
      length_units: ['hours', 'days', 'weeks', 'months'],
    };
    if (isSpecies || isHuman) pack.age_units = isHuman ? ['years'] : ['days', 'weeks', 'months'];
    if (stages.length) pack.line_options = stages.map((stLabel, i) => ({ id: 'st' + i, label: stLabel }));
    if (origin) {
      pack.related_options = [
        { id: 'one', label: 'All from one ' + origin },
        { id: 'several', label: 'From several ' + origins },
        { id: 'none', label: 'Not related' },
        { id: 'dk', label: "Don't know" },
      ];
      pack.related_known_options = [
        { id: 'known', label: 'Yes, I know which ' + origin + ' each is from' },
        { id: 'unknown', label: "No, I don't know" },
      ];
    }
    return pack;
  }
  function downloadTextFile(filename, text, mime) {
    const b = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const u = URL.createObjectURL(b), a = doc.createElement('a');
    a.href = u; a.download = filename; doc.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
  function speciesTemplateMarkdown() {
    return [
      '# Tally Field Patch Document (One Document Per Species or Field)',
      '',
      'Fill in one document per species (or per non-living research field). You can complete it yourself, share it with colleagues, or hand it to an AI assistant to generate a Format 1 Field Patch `.json` file that imports straight into Tally via **Tally Patch -> Import**.',
      '',
      'Want specialist statistical tests and published explanations for your field (for example chronobiology, spectroscopy, chromatography, enzymology, or EMMI)? Email your completed document or `.json` Field Patch to **tally@oscail.app** to collaborate on a co-authored, publishable **Tally Patch**.',
      '',
      '---',
      '',
      '## 1. Identity (One species or field per document)',
      '- **Common name / field name:** (e.g. Zebrafish, Honeybee, Arabidopsis, Raman spectroscopy)',
      '- **Scientific name (if an organism):** (e.g. *Danio rerio*, *Apis mellifera*, *Daphnia magna*)',
      '- **Short unique id (lowercase letters, digits, hyphens):** (e.g. `zebrafish`, `honeybee`)',
      '- **Author / Lab / ORCID (optional, for credit):**',
      '',
      '## 2. Organism Biology & Reproduction (Complete for living species)',
      '- **Reproduction mode:** Sexual (separate sexes) / Sexual (hermaphrodite) / Asexual or clonal / Both sexual and asexual',
      '- **Are females and males kept separately in experiments?** Yes / No / Not applicable',
      '- **Life stages (in order, with typical ages/durations):** (e.g. embryo 0-3 dpf, larva 3-30 dpf, juvenile 1-3 months, adult 3+ months)',
      '- **Origin / family / lineage unit (singular and plural):** (e.g. clutch / clutches, colony / colonies, clone / clones, litter / litters)',
      '- **Common strains, lines, or ecotypes:** (e.g. AB, TU, WIK)',
      '- **Welfare / ARRIVE 2.0 reporting applies (live animals)?** Yes / No',
      '',
      '## 3. Experimental Units, Housing & Study Places',
      '- **One individual / experimental subject (singular & plural):** (e.g. fish / fish, bee / bees, sample / samples)',
      '- **Shared container / housing unit (singular & plural, or "none"):** (e.g. tank / tanks, hive / hives, well / wells)',
      '- **Typical subjects per container:** (e.g. 5)',
      '- **Study place / rack / site (singular & plural):** (e.g. rack / racks, apiary / apiaries, incubator / incubators)',
      '',
      '## 4. Common Measures & Standard Units',
      'List each measure with its scale (`number`, `count`, `score`, `yesno`, `category`, or `time`) and standard unit:',
      '- Measure 1: e.g. Body length | number | mm',
      '- Measure 2: e.g. Survival | time | days',
      '- Measure 3: e.g. Egg count | count | (none)',
      '',
      '## 5. Common Treatments, Delivery & Controls',
      '- Treatment form 1: e.g. Compound added to tank water (usual control: same vehicle/solvent in tank water)',
      '- Treatment form 2: e.g. Diet modification (usual control: standard diet)',
      '',
      '## 6. Specialist Statistical Tests & Explanations (Optional: for upgrading to a full Tally Patch)',
      '- List specialist tests used in your field (common and less common), standard citations, and reporting checklists:',
      '- Example: Chronobiology (cosinor, Rayleigh test, circular mean), Spectroscopy (baseline correction, peak ratios, PCA/PLS), Chromatography (retention peaks, calibration curves), Enzymology (Michaelis-Menten kinetics, Hill fits).',
      '',
      '---',
      '',
      '## 7. Format 1 Field Patch JSON Skeleton (Import directly into Tally)',
      '```json',
      JSON.stringify(buildFieldPatchObject({
        name: 'Zebrafish',
        sciName: 'Danio rerio',
        category: 'species',
        subject: 'zebrafish',
        subjects: 'zebrafish',
        reproduction: 'sexual',
        stages: 'Embryo, Larva, Juvenile, Adult',
        origin: 'clutch',
        origins: 'clutches',
        holder: 'tank',
        holders: 'tanks',
        place: 'rack',
        places: 'racks',
        measures: 'Body length (mm), Survival (days), Swim distance (cm)',
        treatments: 'Compound added to tank water, Diet change',
        endpoint: true,
      }), null, 2),
      '```',
      '',
    ].join('\n');
  }
  function exportFieldPatch(id) {
    const pk = own(root.TRIAL_PACKS, id) ? root.TRIAL_PACKS[id] : null;
    if (!pk) return false;
    downloadTextFile(id + '.field-patch.json', JSON.stringify(pk, null, 2), 'application/json;charset=utf-8');
    return true;
  }
  function openFieldPatchBuilder(opts) {
    const o = opts || {};
    const existing = o.editId && own(root.TRIAL_PACKS, o.editId) ? root.TRIAL_PACKS[o.editId] : null;
    const fromPlan = o.fromPlan || null;
    const initCat = existing
      ? (existing.features && existing.features.consent ? 'human' : (existing.features && (existing.features.origin || existing.features.endpoint || existing.features.sexes) ? 'species' : 'other'))
      : (o.kind === 'animals' || o.kind === 'plants' ? 'species' : o.kind === 'people' ? 'human' : 'other');

    /* Pre-fill measures & treatments from active session / Plan if available */
    let preMeasures = '', preTreat = '';
    if (existing) {
      preMeasures = (existing.measures || []).map(m => m.label + (m.unit ? ' (' + m.unit + ')' : '')).join(', ');
      preTreat = (existing.given_forms || []).map(g => g.label).join(', ');
    } else if (fromPlan) {
      const mLab = fromPlan.measure ? fromPlan.measure + (fromPlan.unit ? ' (' + fromPlan.unit + ')' : '') : '';
      preMeasures = mLab;
      preTreat = fromPlan.given || '';
    } else if (TP() && TP().measures) {
      try {
        const ms = TP().measures();
        if (ms.length) preMeasures = ms.map(m => m.label + (m.unit ? ' (' + m.unit + ')' : '')).join(', ');
      } catch {}
    }

    const mk = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const d = doc.createElement('dialog');
    d.className = 'dlg fp-dlg';
    d.setAttribute('aria-labelledby', 'fp-h');

    const head = mk('div', 'fp-head');
    const hBox = mk('div', '');
    const h2 = mk('h2', '', existing ? tr('Edit Field Patch: {name}', { name: existing.name }) : tr('Build a Field Patch (one per species or field)'));
    h2.id = 'fp-h';
    const sub = mk('p', 'fp-sub', tr('Capture your species or field vocabulary, life stages, reproduction, measures, and units. Reuse it on every study, share the .json file, or send it to Oscail to develop into a full Tally Patch with specialist statistical tests.'));
    hBox.append(h2, sub);
    const xBtn = mk('button', 'fp-x', '\u00d7'); xBtn.type = 'button'; xBtn.setAttribute('aria-label', tr('Close'));
    xBtn.onclick = () => d.close();
    head.append(hBox, xBtn);

    let category = initCat;
    const catRow = mk('div', 'fp-cats');
    const catBtns = [
      ['species', tr('Living species / organism')],
      ['other', tr('Cells, materials, or other field')],
      ['human', tr('Human study')],
    ].map(([cid, lab]) => {
      const b = mk('button', 'fp-cat' + (cid === category ? ' on' : ''), lab);
      b.type = 'button'; b.dataset.cat = cid;
      return b;
    });
    catRow.append(...catBtns);

    const fieldRow = (label, idAttr, ph, val, tagName) => {
      const wrap = mk('label', 'fp-f');
      wrap.append(mk('span', 'fp-fl', label));
      const inp = doc.createElement(tagName || 'input');
      if (!tagName || tagName === 'input') inp.type = 'text';
      inp.className = 'fp-in'; inp.id = idAttr; inp.placeholder = ph || ''; inp.value = val || '';
      wrap.append(inp);
      return { wrap, inp };
    };

    const fName = fieldRow(tr('Species or field name *'), 'fp-name', tr('e.g. Zebrafish, Honeybee, Raman spectroscopy'), existing ? existing.name : '');
    const fSci = fieldRow(tr('Scientific name (optional, one document per species)'), 'fp-sci', tr('e.g. Danio rerio, Apis mellifera'), '');
    const fSubj = fieldRow(tr('One subject / unit (singular) *'), 'fp-subj', tr('e.g. zebrafish, bee, sample'), existing ? existing.words.subject : (fromPlan && fromPlan.subject && fromPlan.subject !== 'subject' ? fromPlan.subject : ''));
    const fSubjs = fieldRow(tr('Plural (auto-filled if blank)'), 'fp-subjs', tr('e.g. zebrafish, bees, samples'), existing ? existing.words.subjects : (fromPlan && fromPlan.subjects && fromPlan.subjects !== 'subjects' ? fromPlan.subjects : ''));
    const fHolder = fieldRow(tr('Container or group (optional, singular)'), 'fp-holder', tr('e.g. tank, hive, pot (blank if separate)'), existing && existing.features.housing !== 'none' ? existing.words.holder : (fromPlan && fromPlan.holder && fromPlan.holder !== 'container' ? fromPlan.holder : ''));
    const fPlace = fieldRow(tr('Where the study runs (singular)'), 'fp-place', tr('e.g. rack, apiary, greenhouse, lab'), existing ? existing.words.place : '');

    /* Species-only block: reproduction (sexual / asexual / both), life stages, origin word */
    const spWrap = mk('div', 'fp-species');
    const reproWrap = mk('label', 'fp-f');
    reproWrap.append(mk('span', 'fp-fl', tr('How does this species reproduce?')));
    const reproSel = doc.createElement('select'); reproSel.className = 'fp-in'; reproSel.id = 'fp-repro';
    for (const [rv, rl] of [
      ['sexual', tr('Sexual (separate sexes: female and male)')],
      ['both', tr('Both sexual and asexual (e.g. aphids, Daphnia, some plants)')],
      ['hermaphrodite', tr('Sexual (hermaphrodite / both in one individual)')],
      ['asexual', tr('Asexual or clonal reproduction')],
    ]) {
      const op = doc.createElement('option'); op.value = rv; op.textContent = rl; reproSel.append(op);
    }
    if (existing && !existing.features.sexes) reproSel.value = 'asexual';
    reproWrap.append(reproSel);
    const fStages = fieldRow(tr('Life stages (comma-separated)'), 'fp-stages', tr('e.g. embryo, larva, juvenile, adult'), existing && Array.isArray(existing.line_options) ? existing.line_options.map(x => x.label).join(', ') : '');
    const fOrigin = fieldRow(tr('Origin / family / lineage word (optional)'), 'fp-origin', tr('e.g. clutch, colony, clone, litter'), existing && existing.words.origin ? existing.words.origin : '');
    spWrap.append(fSci.wrap, reproWrap, fStages.wrap, fOrigin.wrap);

    const fMeas = fieldRow(tr('Common measures and units (comma-separated)'), 'fp-meas', tr('e.g. Body length (mm), Survival (days), Egg count'), preMeasures);
    const fTreat = fieldRow(tr('Common treatments or interventions (optional, comma-separated)'), 'fp-treat', tr('e.g. Added to tank water, Diet change'), preTreat);

    const mkChk = (label, idAttr, checked) => {
      const l = mk('label', 'fp-chk');
      const cb = doc.createElement('input'); cb.type = 'checkbox'; cb.id = idAttr; cb.checked = !!checked;
      l.append(cb, mk('span', '', label));
      return { wrap: l, cb };
    };
    const cEnd = mkChk(tr('Live animal study (enable ARRIVE 2.0 reporting notes)'), 'fp-endpoint', existing ? !!existing.features.endpoint : (o.kind === 'animals'));
    const cCross = mkChk(tr('Each subject can be tested under both conditions (crossover)'), 'fp-cross', existing ? !!existing.features.crossover : (o.kind !== 'animals'));
    const cApart = mkChk(tr('Females and males are housed separately'), 'fp-apart', existing ? !!existing.features.sexes_apart : false);
    const flagsRow = mk('div', 'fp-flags'); flagsRow.append(cEnd.wrap, cCross.wrap, cApart.wrap);

    const prevBox = mk('div', 'fp-preview');
    const msgBox = mk('p', 'fp-msg'); msgBox.setAttribute('role', 'status'); msgBox.hidden = true;

    const currentCfg = () => ({
      id: existing ? existing.id : undefined,
      category,
      name: fName.inp.value,
      sciName: fSci.inp.value,
      subject: fSubj.inp.value,
      subjects: fSubjs.inp.value,
      holder: fHolder.inp.value,
      noHolder: !fHolder.inp.value.trim(),
      place: fPlace.inp.value,
      reproduction: reproSel.value,
      stages: fStages.inp.value,
      origin: fOrigin.inp.value,
      measures: fMeas.inp.value,
      treatments: fTreat.inp.value,
      endpoint: cEnd.cb.checked,
      crossover: cCross.cb.checked,
      sexesApart: cApart.cb.checked,
      sexes: category === 'human' ? true : undefined,
    });
    const refreshView = () => {
      spWrap.hidden = category !== 'species';
      const pk = buildFieldPatchObject(currentCfg());
      const q1 = tr('From each {s}, what will you measure?', { s: pk.words.subject });
      const q2 = pk.features.housing === 'none'
        ? tr('Which {p} will the {ss} be in?', { p: pk.words.places, ss: pk.words.subjects })
        : tr('Will each {s} be on its own, or several together in one {h}?', { s: pk.words.subject, h: pk.words.holder });
      const stageTxt = pk.line_options && pk.line_options.length ? ' · ' + tr('Stages: {st}', { st: pk.line_options.map(x => x.label).join(', ') }) : '';
      prevBox.replaceChildren(
        mk('b', '', tr('Live preview: ')),
        doc.createTextNode('"' + q1 + '"  ·  "' + q2 + '"' + stageTxt));
    };
    catBtns.forEach(b => {
      b.onclick = () => {
        category = b.dataset.cat;
        catBtns.forEach(x => x.classList.toggle('on', x === b));
        if (category === 'species' && !cEnd.cb.checked && o.kind === 'animals') cEnd.cb.checked = true;
        if (category !== 'species') cEnd.cb.checked = false;
        refreshView();
      };
    });
    for (const elIn of [fName.inp, fSci.inp, fSubj.inp, fSubjs.inp, fHolder.inp, fPlace.inp, fStages.inp, fOrigin.inp, fMeas.inp, fTreat.inp, reproSel, cEnd.cb, cCross.cb, cApart.cb]) {
      elIn.addEventListener('input', refreshView);
      elIn.addEventListener('change', refreshView);
    }

    const doSave = alsoDownload => {
      if (!fName.inp.value.trim()) {
        msgBox.textContent = tr('Please enter a name for your species or field.'); msgBox.hidden = false; fName.inp.focus(); return;
      }
      if (!fSubj.inp.value.trim()) {
        msgBox.textContent = tr('Please enter what one subject or unit is called (e.g. zebrafish, bee, sample).'); msgBox.hidden = false; fSubj.inp.focus(); return;
      }
      const pk = buildFieldPatchObject(currentCfg());
      const jsonText = JSON.stringify(pk, null, 2);
      if (!root.TallyField || typeof root.TallyField.ownAdd !== 'function') {
        msgBox.textContent = tr('Field Patch storage is not available in this window.'); msgBox.hidden = false; return;
      }
      const res = root.TallyField.ownAdd(jsonText);
      if (!res.ok) { msgBox.textContent = res.why; msgBox.hidden = false; return; }
      if (alsoDownload) downloadTextFile(res.id + '.field-patch.json', jsonText, 'application/json;charset=utf-8');
      d.close();
      if (held) activateFieldPrimary(res.id);
      else renderFieldSide();
    };

    const grid2 = (a, b) => { const g = mk('div', 'fp-row2'); g.append(a, b); return g; };
    const body = mk('div', 'fp-body');
    body.append(catRow, fName.wrap, grid2(fSubj.wrap, fSubjs.wrap), spWrap, grid2(fHolder.wrap, fPlace.wrap), fMeas.wrap, fTreat.wrap, flagsRow, prevBox, msgBox);

    const foot = mk('div', 'fp-foot');
    const tplBtn = mk('button', 'fp-link', tr('Download blank species document (.md)')); tplBtn.type = 'button';
    tplBtn.onclick = () => downloadTextFile('tally-field-patch-template.md', speciesTemplateMarkdown(), 'text/markdown;charset=utf-8');
    const dlBtn = mk('button', 'btn', tr('Save & download .json')); dlBtn.type = 'button';
    dlBtn.onclick = () => doSave(true);
    const saveBtn = mk('button', 'btn primary', tr('Save & use Field Patch')); saveBtn.type = 'button';
    saveBtn.onclick = () => doSave(false);
    foot.append(tplBtn, mk('span', 'grow'), dlBtn, saveBtn);

    d.append(head, body, foot);
    d.addEventListener('close', () => d.remove());
    doc.body.append(d);
    refreshView();
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    fName.inp.focus();
  }

  let sideQuery = '', fpPop = null, fpAnchor = null, lastRailSig = '';
  function activeFieldSummary(st) {
    const state = st || (TP() && TP().state && TP().state()) || (held ? read(held) : null);
    const allLoaded = state ? loadedPatches(state) : [], cat = fieldCatalog();
    const fields = allLoaded.filter(x => x.kind !== 'patch');
    const tallyPatches = cat.filter(x => x.kind === 'patch');
    return { primary: fields[0] || null, fields, tallyPatches, fieldCount: cat.length - tallyPatches.length };
  }
  function downloadSpeciesDoc() {
    downloadTextFile('tally-field-patch-template.md', speciesTemplateMarkdown(), 'text/markdown;charset=utf-8');
  }
  function closeFieldPatchesMenu() {
    if (!fpPop) return;
    if (fpPop._cleanup) fpPop._cleanup();
    if (typeof fpPop.close === 'function' && fpPop.open) fpPop.close();
    fpPop.remove();
    fpPop = null;
    fpAnchor = null;
  }
  function populateFieldPopover(pop, st, statusNote) {
    const state = st || (TP() && TP().state && TP().state()) || (held ? read(held) : null);
    const sum = activeFieldSummary(state);
    const fieldLoaded = sum.fields;
    const tpLoaded = root.TallyPatches && typeof root.TallyPatches.list === 'function'
      ? root.TallyPatches.list().filter(x => x && x.kind !== 'field')
      : [];
    const mk = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

    const head = mk('div', 'fp-head');
    const hWrap = mk('div', '');
    hWrap.append(
      mk('h2', '', tr('Patches for this study')),
      mk('p', 'fp-sub', tr('How they work together: Tally Patches (specialist statistical tests and explanations) take priority for analysis rules; your primary Field Patch sets the species, wording, measures, and units.')));
    const closeX = mk('button', 'fp-x', '\u00d7'); closeX.type = 'button'; closeX.setAttribute('aria-label', tr('Close')); closeX.onclick = closeFieldPatchesMenu;
    head.append(hWrap, closeX);

    /* Active locked-in banner: ALWAYS visible at the top, never obscured by search results */
    const activeBar = mk('div', 'phub-active');
    const secNames = fieldLoaded.slice(1).map(x => tr(x.label));
    const actLeft = mk('div', 'phub-act-item');
    actLeft.append(
      mk('span', 'phub-act-lbl', tr('Primary Field Patch (locked in)')),
      mk('strong', 'phub-act-val', sum.primary ? tr(sum.primary.label) : tr('None chosen yet')),
      secNames.length ? mk('small', 'phub-act-sub', tr('Secondary: {list}', { list: secNames.join(', ') })) : '');
    const actRight = mk('div', 'phub-act-item');
    actRight.append(
      mk('span', 'phub-act-lbl', tr('Specialist Tally Patches')),
      mk('strong', 'phub-act-val', tpLoaded.length ? tpLoaded.map(x => x.name || x.id).join(', ') : tr('None active')));
    activeBar.append(actLeft, actRight);

    /* Left column: Field Patches */
    const colField = mk('section', 'phub-col');
    colField.append(mk('h3', 'phub-ch', tr('Field Patches ({n})', { n: sum.fieldCount })));

    const inp = doc.createElement('input');
    inp.type = 'search'; inp.id = 'qf-field-search'; inp.className = 'qf-fin';
    inp.placeholder = tr('Type to search species or field (e.g. mice, chemistry)...');
    inp.setAttribute('aria-label', tr('Search Field Patches'));
    inp.setAttribute('autocomplete', 'off');
    inp.value = sideQuery;

    const listBox = mk('div', 'phub-list');
    const drawList = () => {
      const hits = searchFields(inp.value);
      if (!hits.length) {
        listBox.replaceChildren(mk('p', 'qf-side-empty', tr('No matching Field Patch found. Use "+ Build a Field Patch" below to create one.')));
        return;
      }
      const loadedIds = new Set(fieldLoaded.map(x => x.id));
      const primId = sum.primary ? sum.primary.id : '';
      const ordered = !inp.value.trim()
        ? fieldLoaded.concat(hits.filter(x => !loadedIds.has(x.id)))
        : hits;
      listBox.replaceChildren(...ordered.map(it => {
        const isPrim = it.id === primId;
        const isLoaded = loadedIds.has(it.id);
        const row = mk('div', 'phub-row' + (isPrim ? ' is-prim' : isLoaded ? ' is-sec' : ''));
        row.dataset.fid = it.id;
        const ic = mk('span', 'qf-fic'); ic.innerHTML = FIELD_ICONS[it.icon] || FIELD_ICONS.patch;
        const txt = mk('div', 'qf-ftxt');
        txt.append(mk('b', '', tr(it.label)), it.note ? mk('small', '', tr(it.note)) : '');
        const acts = mk('div', 'qf-pchip-acts');
        if (isPrim) {
          acts.append(mk('span', 'pack-lock-tag', tr('Locked in (Primary)')));
        } else if (isLoaded) {
          acts.append(mk('span', 'phub-sec-tag', tr('Secondary')));
          const prom = mk('button', 'qf-pbtn', tr('Make primary')); prom.type = 'button';
          prom.onclick = () => activateFieldPrimary(it.id);
          const rem = mk('button', 'qf-px', '\u00d7'); rem.type = 'button'; rem.setAttribute('aria-label', tr('Remove {name}', { name: it.label }));
          rem.onclick = () => removeFieldPatch(it.id);
          acts.append(prom, rem);
        } else if (fieldLoaded.length) {
          const addSec = mk('button', 'qf-pbtn', tr('+ Secondary')); addSec.type = 'button';
          addSec.title = tr('Keep {p} as primary and add {n} as a secondary Field Patch', { p: sum.primary ? sum.primary.label : '', n: it.label });
          addSec.onclick = () => pickFieldPatch(it);
          const swPrim = mk('button', 'qf-pbtn', tr('Switch primary')); swPrim.type = 'button';
          swPrim.title = tr('Switch this study\'s wording and options to {n}', { n: it.label });
          swPrim.onclick = () => activateFieldPrimary(it.id);
          acts.append(addSec, swPrim);
        } else {
          const useBtn = mk('button', 'qf-pbtn', tr('Use as primary')); useBtn.type = 'button';
          useBtn.onclick = () => activateFieldPrimary(it.id);
          acts.append(useBtn);
        }
        if (it.isOwn) {
          const ed = mk('button', 'qf-pbtn', tr('Edit')); ed.type = 'button';
          ed.onclick = () => { closeFieldPatchesMenu(); openFieldPatchBuilder({ editId: it.id }); };
          acts.append(ed);
        }
        row.append(ic, txt, acts);
        return row;
      }));
    };
    inp.addEventListener('input', () => { sideQuery = inp.value; drawList(); });
    drawList();

    const fieldFoot = mk('div', 'phub-acts');
    const buildBtn = mk('button', 'btn primary', tr('+ Build a Field Patch')); buildBtn.type = 'button';
    buildBtn.onclick = () => { closeFieldPatchesMenu(); openFieldPatchBuilder(); };
    const tplBtn = mk('button', 'btn', tr('Species doc (.md)')); tplBtn.type = 'button';
    tplBtn.onclick = downloadSpeciesDoc;
    fieldFoot.append(buildBtn, tplBtn);
    colField.append(inp, listBox, fieldFoot);

    /* Right column: Specialist Tally Patches */
    const colTally = mk('section', 'phub-col phub-col-tp');
    colTally.append(
      mk('h3', 'phub-ch', tr('Tally Patches (specialist packs)')),
      mk('p', 'phub-desc', tr('Tally Patches add specialist statistical tests, domain checks, and detailed explanations (for example chronobiology or spectroscopy). They are data-only JSON files verified before loading.')));
    if (tpLoaded.length) {
      const ul = mk('div', 'phub-tplist');
      tpLoaded.forEach(tp => {
        const card = mk('div', 'phub-row is-prim');
        const txt = mk('div', 'qf-ftxt');
        txt.append(mk('b', '', tp.name || tp.id), mk('small', '', (tp.kindLabel || tr('Tally Patch')) + (tp.version ? ' v' + tp.version : '')));
        card.append(txt, mk('span', 'pack-lock-tag', tr('Active')));
        ul.append(card);
      });
      colTally.append(ul);
    } else {
      colTally.append(mk('p', 'qf-side-empty', tr('No specialist Tally Patch installed yet. Standard Tally statistics and Field Patches work out of the box.')));
    }
    const tpFoot = mk('div', 'phub-acts');
    const importBtn = mk('button', 'btn', tr('Import or manage Tally Patches (.json)')); importBtn.type = 'button';
    importBtn.onclick = () => {
      closeFieldPatchesMenu();
      if (root.TallyPatches && typeof root.TallyPatches.open === 'function') {
        root.TallyPatches.open();
        const dlg = doc.querySelector('dialog.patches-dlg');
        if (dlg) dlg.addEventListener('close', () => { if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail(); }, { once: true });
      }
    };
    tpFoot.append(importBtn);
    colTally.append(tpFoot);

    const grid = mk('div', 'phub-grid');
    grid.append(colField, colTally);

    const body = mk('div', 'phub-body');
    body.append(activeBar, statusNote ? mk('p', 'qf-side-note', statusNote) : '', grid);

    const foot = mk('div', 'fp-foot');
    const doneBtn = mk('button', 'btn primary', tr('Done')); doneBtn.type = 'button'; doneBtn.onclick = closeFieldPatchesMenu;
    foot.append(doneBtn);

    pop.replaceChildren(head, body, foot);
  }
  function openFieldPatchesMenu(anchor) {
    if (fpPop) { closeFieldPatchesMenu(); return; }
    if (!doc.body) return;
    sideQuery = '';
    const dlg = doc.createElement('dialog');
    dlg.id = 'qf-fp-pop';
    dlg.className = 'patches-hub';
    dlg.setAttribute('aria-label', tr('Patches for this study'));
    populateFieldPopover(dlg);
    dlg.addEventListener('click', e => {
      if (e.target === dlg) {
        const r = dlg.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeFieldPatchesMenu();
      }
    });
    dlg.addEventListener('close', () => { fpPop = null; fpAnchor = null; dlg.remove(); });
    doc.body.append(dlg);
    fpPop = dlg;
    fpAnchor = anchor || null;
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }
  function renderFieldSide(st, statusNote) {
    if (fpPop && fpPop.isConnected) populateFieldPopover(fpPop, st, statusNote);
    const sum = activeFieldSummary(st);
    const sig = `${sum.primary ? sum.primary.id : ''}|${sum.fields.length}|${sum.tallyPatches.length}`;
    if (sig !== lastRailSig) {
      lastRailSig = sig;
      if (root.TallyShell && typeof root.TallyShell.renderRail === 'function') root.TallyShell.renderRail();
    }
  }

  /* ---- Save & talk to your advisor: two-way Tally review file (.tally-review.json), 2-tab review workspace, Word (.docx) & email ---- */
  const REVIEW_FMT = 'tally-advisor-review';
  const REVIEW_MAX_BYTES = 512 * 1024;
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  function sanitizeJsonValue(v, depth) {
    if (depth > 8) return null;
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string') return v.slice(0, 2000);
    if (Array.isArray(v)) return v.slice(0, 120).map(x => sanitizeJsonValue(x, depth + 1));
    if (typeof v === 'object') {
      const out = Object.create(null);
      let count = 0;
      for (const k of Object.keys(v)) {
        if (FORBIDDEN_KEYS.has(k) || k.length > 80) continue;
        if (++count > 120) break;
        out[k] = sanitizeJsonValue(v[k], depth + 1);
      }
      return Object.assign({}, out);
    }
    return null;
  }
  function pendingQuestions(opts) {
    if (!TP() || typeof TP().pendingQuestions !== 'function') return [];
    const cur = pid();
    if (cur && cur !== held && TP().reopen) TP().reopen();
    return TP().pendingQuestions(opts || {});
  }
  function formatAnswerPreview(qid, ans) {
    if (ans === undefined || ans === null) return '';
    if (typeof ans === 'string') return ans.trim();
    if (typeof ans !== 'object') return String(ans);
    if (ans.nd) return tr('Not decided yet');
    if (qid === 'o_about') {
      const parts = [];
      if (ans.nf) parts.push(`${ans.nf} female`);
      if (ans.nm) parts.push(`${ans.nm} male`);
      if (!parts.length && ans.n) parts.push(`${ans.n} total`);
      return parts.join(', ');
    }
    if (ans.v != null && String(ans.v).trim()) return `${ans.v}${ans.unit ? ' ' + ans.unit : ''}`;
    const sh = TP() && typeof TP().shown === 'function' ? TP().shown(qid) : null;
    const opts = (sh && Array.isArray(sh.options)) ? sh.options : [];
    const labelOf = id => { const hit = opts.find(o => o.id === id); return hit ? hit.label : id; };
    const bits = [];
    if (Array.isArray(ans.ids) && ans.ids.length) {
      ans.ids.forEach(id => {
        let lbl = labelOf(id);
        if (ans.quals && ans.quals[id]) lbl += `: ${ans.quals[id]}`;
        bits.push(lbl);
      });
    } else if (ans.id) {
      bits.push(labelOf(ans.id));
    }
    if (ans.wt || ans.mutant) bits.push([ans.wt ? `WT: ${ans.wt}` : '', ans.mutant ? `Mutant: ${ans.mutant}` : ''].filter(Boolean).join(', '));
    if (ans.text && String(ans.text).trim()) bits.push(String(ans.text).trim());
    return bits.filter(Boolean).join('; ').slice(0, 140);
  }
  function allStudyQuestions() {
    if (!TP() || !TP().state || !TP().shownIds) return [];
    const cur = pid();
    if (cur && cur !== held && TP().reopen) TP().reopen();
    const st = TP().state() || {};
    const ans = st.answers || {};
    const curId = pid();
    const notes = (curId && advNotesOf[curId]) || {};
    const rev = (curId && advReviewOf[curId]) || null;
    const pendMap = new Map(pendingQuestions({ includeCurrent: false }).map(x => [x.id, x]));
    const flaggedSet = new Set((rev && Array.isArray(rev.pendingIds)) ? rev.pendingIds : []);
    const skipTypes = new Set(['open', 'dash', 'start', 'sus', 'finish', 'stamp', 'summary', 'picture', 'nod', 'number_can_do']);
    const screens = (root.TRIAL_QUESTIONS && Array.isArray(root.TRIAL_QUESTIONS.screens)) ? root.TRIAL_QUESTIONS.screens : [];
    const visible = new Set(TP().shownIds());
    const out = [];
    for (const q of screens) {
      if (!q || !q.id || !visible.has(q.id) || skipTypes.has(q.type)) continue;
      if (q.id === 'g_data' || q.id === 'n_kind' || q.id === 'o_org') continue;
      const sh = TP().shown ? TP().shown(q.id) : null;
      const qText = (sh && sh.text) || q.text || q.id;
      const preview = formatAnswerPreview(q.id, ans[q.id]);
      const pend = pendMap.get(q.id) || null;
      out.push({
        id: q.id,
        section: q.section || 's1',
        question: qText,
        answerText: preview,
        isAnswered: !!preview && !pend,
        isPending: !!pend,
        wasFlagged: flaggedSet.has(q.id),
        status: pend ? pend.status : (preview ? tr('Answered') : tr('Not answered yet')),
        note: typeof notes[q.id] === 'string' ? notes[q.id] : '',
      });
    }
    return out;
  }
  function buildAdvisorReviewObject(items, role) {
    const P0 = P(), p = P0 && P0.project ? P0.project() : null;
    const st = TP() && TP().state ? TP().state() : {};
    const curId = pid();
    const curRev = curId ? advReviewOf[curId] : null;
    const curNotes = curId ? advNotesOf[curId] : null;
    const list = Array.isArray(items) ? items : pendingQuestions({ includeCurrent: true });
    const studyName = (p && (p.title || p.name)) || (curRev && curRev.studyName) || tr('Untitled study');
    const prevFlagged = (curRev && Array.isArray(curRev.pendingIds)) ? curRev.pendingIds : [];
    const pendingIds = [...new Set(list.map(x => x.id).concat(role === 'advisor-reply' ? prevFlagged : []))].slice(0, 200);
    const notes = {};
    if (curNotes && typeof curNotes === 'object') {
      for (const [k, v] of Object.entries(curNotes)) {
        if (!FORBIDDEN_KEYS.has(k) && typeof v === 'string' && v.trim()) notes[k] = v.trim().slice(0, 1000);
      }
    }
    return {
      format: REVIEW_FMT,
      version: 1,
      role: role === 'advisor-reply' ? 'advisor-reply' : 'student-request',
      exportedAt: new Date().toISOString(),
      studyName: String(studyName).slice(0, 200),
      pack: typeof st.pack === 'string' ? st.pack : null,
      fields: Array.isArray(st.fields) ? st.fields.filter(x => typeof x === 'string').slice(0, 20) : [],
      answers: sanitizeJsonValue(st.answers || {}, 0) || {},
      pendingIds,
      advisorNotes: notes,
    };
  }
  function checkAdvisorReview(raw) {
    if (typeof raw === 'string') {
      if (raw.length > REVIEW_MAX_BYTES) return { ok: false, error: tr('This review file is too large (over 512 KB).') };
      try { raw = JSON.parse(raw); } catch { return { ok: false, error: tr('This file is not valid JSON.') }; }
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: tr('This is not a Tally advisor review file.') };
    }
    if (raw.format !== REVIEW_FMT || raw.version !== 1) {
      return { ok: false, error: tr('This file is not a supported Tally advisor review file (.tally-review.json).') };
    }
    const validIds = new Set(((root.TRIAL_QUESTIONS && root.TRIAL_QUESTIONS.screens) || []).map(s => s.id));
    validIds.add('o_contrast');
    validIds.add('n_domain');
    const cleanAns = {};
    if (raw.answers && typeof raw.answers === 'object' && !Array.isArray(raw.answers)) {
      for (const k of Object.keys(raw.answers)) {
        if (FORBIDDEN_KEYS.has(k)) continue;
        if (validIds.size > 2 && !validIds.has(k) && !/^o_(unit|unitask|mname)_\d+$/.test(k)) continue;
        const sv = sanitizeJsonValue(raw.answers[k], 0);
        if (sv !== undefined && sv !== null) cleanAns[k] = sv;
      }
    }
    const cleanNotes = {};
    if (raw.advisorNotes && typeof raw.advisorNotes === 'object' && !Array.isArray(raw.advisorNotes)) {
      let c = 0;
      for (const k of Object.keys(raw.advisorNotes)) {
        if (FORBIDDEN_KEYS.has(k) || typeof raw.advisorNotes[k] !== 'string') continue;
        if (++c > 200) break;
        const t = raw.advisorNotes[k].trim().slice(0, 1000);
        if (t) cleanNotes[k] = t;
      }
    }
    const pendingIds = Array.isArray(raw.pendingIds)
      ? raw.pendingIds.filter(x => typeof x === 'string' && x.length <= 64).slice(0, 200)
      : [];
    const fields = Array.isArray(raw.fields)
      ? raw.fields.filter(x => typeof x === 'string' && x.length <= 64).slice(0, 20)
      : [];
    const pack = typeof raw.pack === 'string' && raw.pack.length <= 64 && !FORBIDDEN_KEYS.has(raw.pack) ? raw.pack : null;
    const studyName = typeof raw.studyName === 'string' ? raw.studyName.trim().slice(0, 200) : '';
    const role = raw.role === 'advisor-reply' ? 'advisor-reply' : 'student-request';
    return { ok: true, data: { format: REVIEW_FMT, version: 1, role, studyName, pack, fields, answers: cleanAns, pendingIds, advisorNotes: cleanNotes } };
  }
  async function downloadAdvisorReview(items, role) {
    const obj = buildAdvisorReviewObject(items, role);
    const suffix = obj.role === 'advisor-reply' ? 'Advisor reply' : 'For advisor';
    const fn = `${advisorFileBase()} - ${suffix}.tally-review.json`;
    const text = JSON.stringify(obj, null, 2);
    const MIME = 'application/json;charset=utf-8';
    if (root.TallyApp && typeof root.TallyApp.saveFile === 'function') {
      await root.TallyApp.saveFile(fn, text, MIME);
    } else {
      downloadTextFile(fn, text, MIME);
    }
    return { ok: true, fileName: fn, data: obj };
  }
  function importAdvisorReview(rawOrText) {
    const chk = checkAdvisorReview(rawOrText);
    if (!chk.ok) return chk;
    const d = chk.data;
    const P0 = P();
    let id = pid();
    if (!id && P0 && typeof P0.addProject === 'function') {
      const created = P0.addProject(d.studyName || tr('Advisor review'), 'plan');
      id = created && created.id;
    }
    if (!id) return { ok: false, error: tr('Open or start a project first to import an advisor review.') };
    const st = Object.assign({ answers: {}, notes: {}, visits: [], history: [], rec: {}, sus: {} }, read(id));
    if (d.pack && (!st.pack || d.role === 'student-request')) st.pack = d.pack;
    if (d.fields.length && (!Array.isArray(st.fields) || !st.fields.length || d.role === 'student-request')) st.fields = d.fields.slice();
    st.answers = Object.assign({}, st.answers || {});
    let updatedCount = 0;
    const updatedIds = [];
    for (const [k, v] of Object.entries(d.answers)) {
      const prev = st.answers[k];
      if (JSON.stringify(prev) !== JSON.stringify(v)) {
        st.answers[k] = v;
        updatedCount++;
        updatedIds.push(k);
      }
    }
    st.advisorNotes = Object.assign({}, advNotesOf[id] || st.advisorNotes || {}, d.advisorNotes);
    st.advisorReview = {
      role: d.role,
      studyName: d.studyName,
      pendingIds: d.pendingIds,
      importedAt: new Date().toISOString(),
    };
    advNotesOf[id] = st.advisorNotes;
    advReviewOf[id] = st.advisorReview;
    const fl = TP() && TP().flow ? TP().flow() : [];
    if (d.pendingIds.length && fl.length) {
      const firstIdx = fl.indexOf(d.pendingIds[0]);
      if (firstIdx >= 0 && (!st.at || d.role === 'student-request')) st.at = firstIdx;
    } else if (!st.at && st.pack && fl.length > 2) {
      st.at = 2;
    }
    write(id, st);
    if (P0 && P0.project && P0.rename && d.studyName) {
      const proj = P0.project(id);
      if (proj && (!proj.name || /^New experiment$/i.test(proj.name))) {
        P0.rename(id, d.studyName);
      }
    }
    if (TP() && TP().reopen) TP().reopen();
    handOver();
    if (root.TallyShell && typeof root.TallyShell.renderRail === 'function') root.TallyShell.renderRail();
    if (root.TallyApp && typeof root.TallyApp.show === 'function' && d.role === 'student-request') {
      root.TallyApp.show('questions');
    }
    const noteCount = Object.keys(d.advisorNotes || {}).length;
    const summary = d.role === 'advisor-reply'
      ? tr('Imported advisor reply: {n} answer(s) updated{m}.', { n: updatedCount, m: noteCount ? ` and ${noteCount} advisor note(s) added` : '' })
      : tr('Loaded "{name}" for advisor review ({n} question(s) flagged). Answer any question in Tally, then click Save advisor reply.', { name: d.studyName || tr('study'), n: d.pendingIds.length });
    return { ok: true, role: d.role, updatedCount, updatedIds, noteCount, pendingIds: d.pendingIds, summary };
  }
  function pickAndImportAdvisorReview(onDone) {
    const inp = doc.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,.tally-review.json,application/json';
    inp.hidden = true;
    inp.onchange = () => {
      const f = inp.files && inp.files[0];
      inp.remove();
      if (!f) return;
      if (f.size > REVIEW_MAX_BYTES) {
        const err = { ok: false, error: tr('This review file is too large (over 512 KB).') };
        if (onDone) onDone(err);
        else if (root.TallyApp && root.TallyApp.say) root.TallyApp.say(err.error, 'error');
        return;
      }
      const r = new FileReader();
      r.onload = () => {
        const res = importAdvisorReview(String(r.result || ''));
        if (onDone) onDone(res);
        else if (res.ok) openAdvisorDialog({ includeCurrent: false, initialBanner: res.summary, mode: res.role === 'student-request' ? 'advisor' : 'student' });
        else if (root.TallyApp && root.TallyApp.say) root.TallyApp.say(res.error || tr('Could not import review file.'), 'error');
      };
      r.readAsText(f);
    };
    doc.body.appendChild(inp);
    inp.click();
  }
  function advisorSummaryRows() {
    const P0 = P(), p = P0 && P0.project ? P0.project() : null;
    const ab = TP() && TP().about ? TP().about() : {};
    const st = TP() && TP().state ? TP().state() : {};
    const a = (st && st.answers) || {};
    const rows = [];
    rows.push({ label: tr('Study name'), value: (p && (p.title || p.name)) || tr('Untitled study') });
    rows.push({ label: tr('Date'), value: new Date().toISOString().slice(0, 10) });
    if (ab.pack && ab.pack.name) rows.push({ label: tr('Field'), value: ab.pack.name });
    if (ab.pack && ab.pack.words && ab.pack.words.subjects) rows.push({ label: tr('Subjects'), value: ab.pack.words.subjects });
    if (ab.main && ab.main.label) rows.push({ label: tr('Main outcome'), value: ab.main.unit ? `${ab.main.label} (${ab.main.unit})` : ab.main.label });
    if (typeof a.o_given === 'string' && a.o_given.trim() && a.o_given !== 'what is given') rows.push({ label: tr('Treatment or factor'), value: a.o_given.trim() });
    return rows;
  }
  function advisorDocxBlocks(items) {
    const list = Array.isArray(items) ? items : pendingQuestions({ includeCurrent: true });
    const P0 = P(), p = P0 && P0.project ? P0.project() : null;
    const name = (p && (p.title || p.name)) || tr('Untitled study');
    const blocks = [
      { kind: 'title', text: tr('Questions to Check With Your Advisor') },
      { kind: 'subtitle', text: `${name} (${new Date().toISOString().slice(0, 10)})` },
      { kind: 'para', runs: [tr('Your progress is saved in Tally. Talk to your advisor to find answers for the questions below, then reopen this project in Tally and update them before sealing your study plan.')] },
      { kind: 'heading', text: tr('Study details decided so far') },
      { kind: 'rows', rows: advisorSummaryRows() },
      { kind: 'heading', text: tr('Questions for your advisor') },
    ];
    if (!list.length) {
      blocks.push({ kind: 'para', runs: [tr('No open or unsure questions were recorded yet. Review the study details above with your advisor to confirm everything is ready.')] });
      return blocks;
    }
    const tableRows = list.map((it, idx) => {
      const qRuns = [{ text: it.question, bold: true }];
      if (it.required) qRuns.push('  ', { text: tr('[Needed before choosing test]'), italic: true });
      qRuns.push('\n', { text: tr('Current status: '), italic: true }, it.status);
      if (it.why) qRuns.push('\n', { text: tr('Why it matters: '), italic: true }, it.why);
      return [String(idx + 1), qRuns, ''];
    });
    blocks.push({
      kind: 'table',
      title: '',
      columns: ['#', tr('Question & context'), tr('Advisor answer / notes')],
      rows: tableRows,
    });
    return blocks;
  }
  function advisorMarkdown(items) {
    const list = Array.isArray(items) ? items : pendingQuestions({ includeCurrent: true });
    const P0 = P(), p = P0 && P0.project ? P0.project() : null;
    const name = (p && (p.title || p.name)) || tr('Untitled study');
    const lines = [
      `# ${tr('Questions to Check With Your Advisor')}`,
      '',
      tr('Your progress is saved in Tally. Talk to your advisor to find answers for these questions, then reopen your project in Tally to enter them.'),
      '',
      `## ${tr('Study details decided so far')}`,
      ...advisorSummaryRows().map(r => `- **${r.label}:** ${r.value}`),
      '',
      `## ${tr('Questions for your advisor')}`,
      '',
    ];
    if (!list.length) {
      lines.push(tr('No open or unsure questions were recorded yet. Use this summary to review your study design with your advisor.'));
    } else {
      list.forEach((it, idx) => {
        lines.push(`${idx + 1}. ${it.question}${it.required ? ` (${tr('needed before choosing test')})` : ''}`);
        lines.push(`   - ${tr('Current status')}: ${it.status}`);
        if (it.why) lines.push(`   - ${tr('Why it matters')}: ${it.why}`);
        lines.push(`   - ${tr('Advisor answer')}: ______________________________`);
        lines.push('');
      });
    }
    lines.push(`*(${tr('Generated by Tally for')} ${name})*`);
    return lines.join('\n');
  }
  function advisorFileBase() {
    const P0 = P(), p = P0 && P0.project ? P0.project() : null;
    const raw = (p && (p.title || p.name)) || 'study';
    return raw.replace(/[^\w -]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60) || 'study';
  }
  async function downloadAdvisorDocx(items) {
    const list = Array.isArray(items) ? items : pendingQuestions({ includeCurrent: true });
    const fn = `${advisorFileBase()} - Questions for advisor.docx`;
    const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (root.TallyReportDocx && typeof root.TallyReportDocx.build === 'function') {
      const bytes = root.TallyReportDocx.build(advisorDocxBlocks(list), { title: tr('Questions for Your Advisor') });
      if (root.TallyApp && typeof root.TallyApp.saveFile === 'function') {
        await root.TallyApp.saveFile(fn, bytes, DOCX);
      } else {
        const b = new Blob([bytes], { type: DOCX }), u = URL.createObjectURL(b), a = doc.createElement('a');
        a.href = u; a.download = fn; doc.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(u), 4000);
      }
      return true;
    }
    downloadAdvisorMd(list);
    return true;
  }
  function downloadAdvisorMd(items) {
    const list = Array.isArray(items) ? items : pendingQuestions({ includeCurrent: true });
    downloadTextFile(`${advisorFileBase()} - Questions for advisor.md`, advisorMarkdown(list), 'text/markdown;charset=utf-8');
  }
  function openAdvisorDialog(opts) {
    const o = opts || {};
    const P0 = P();
    if (P0 && typeof P0.save === 'function') P0.save();
    if (TP() && TP().state) root.TRIAL_HOST.save(TP().state());
    const curId = pid();
    const revMeta = (curId && advReviewOf[curId]) || null;
    const isAdvisorMode = o.mode === 'advisor' || (o.mode !== 'student' && !!(revMeta && revMeta.role === 'student-request'));
    const items = pendingQuestions({ includeCurrent: o.includeCurrent !== false });
    const allQs = allStudyQuestions();
    const flaggedExtra = isAdvisorMode && revMeta && Array.isArray(revMeta.pendingIds)
      ? revMeta.pendingIds.filter(id => !items.some(x => x.id === id)).map(id => {
          const hit = allQs.find(q => q.id === id);
          return hit ? { id: hit.id, question: hit.question, status: hit.answerText ? `${tr('Answered')}: ${hit.answerText}` : tr('Answered'), required: false, why: '', answered: true } : null;
        }).filter(Boolean)
      : [];
    const tab1Items = items.concat(flaggedExtra);

    const prev = doc.querySelector('dialog.adv-dlg');
    if (prev) prev.remove();
    const mk = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const d = doc.createElement('dialog');
    d.className = 'adv-dlg';
    d.setAttribute('aria-labelledby', 'adv-h');

    const head = mk('div', 'fp-head');
    const hWrap = mk('div', '');
    const h = mk('h2', '', isAdvisorMode ? tr('Advisor review: answer questions directly in Tally') : tr('Talk to your advisor to find answers for these questions')); h.id = 'adv-h';
    const sub = mk('p', 'fp-sub', isAdvisorMode
      ? tr('Answer the flagged questions below or browse all 4 parts of the study, then click Save advisor reply to send a Tally review file back to your student.')
      : tr('Your progress is saved automatically in Tally on your computer. Send a Tally review file (.tally-review.json) or Word handout to your advisor, then import their reply straight back into Tally.'));
    hWrap.append(h, sub);
    const closeX = mk('button', 'fp-x', '\u00d7'); closeX.type = 'button'; closeX.setAttribute('aria-label', tr('Close')); closeX.onclick = () => d.close();
    head.append(hWrap, closeX);

    const body = mk('div', 'adv-body');
    const savedPill = mk('div', 'adv-saved', o.initialBanner || (isAdvisorMode
      ? tr('Reviewing student study in Tally. Click "Answer in Tally" on any question, or add an advisor note below.')
      : tr('Progress saved locally in Tally. You can safely close Tally and come back later, or export a Tally review file for your advisor.')));
    body.append(savedPill);

    const sumRows = advisorSummaryRows();
    if (sumRows.length) {
      const sumBox = mk('div', 'adv-sum');
      sumBox.append(mk('span', 'adv-sum-h', tr('Decided so far: ')));
      sumBox.append(doc.createTextNode(sumRows.filter(r => r.label !== tr('Date')).map(r => `${r.label}: ${r.value}`).join(' \u00b7 ')));
      body.append(sumBox);
    }

    let activeTab = o.tab === 'all' ? 'all' : 'flagged';
    let partFilter = 'all';
    const tabBar = mk('div', 'adv-tabs'); tabBar.setAttribute('role', 'tablist');
    const tabFlagBtn = mk('button', 'adv-tab', isAdvisorMode ? tr('Questions for you ({n})', { n: tab1Items.length }) : tr('Questions for advisor ({n})', { n: tab1Items.length }));
    tabFlagBtn.type = 'button'; tabFlagBtn.setAttribute('role', 'tab'); tabFlagBtn.dataset.advTab = 'flagged';
    const tabAllBtn = mk('button', 'adv-tab', tr('All study questions ({n})', { n: allQs.length }));
    tabAllBtn.type = 'button'; tabAllBtn.setAttribute('role', 'tab'); tabAllBtn.dataset.advTab = 'all';
    tabBar.append(tabFlagBtn, tabAllBtn);
    body.append(tabBar);

    const panel = mk('div', 'adv-panel');
    body.append(panel);

    const saveNote = (qid, val) => {
      const id = pid();
      if (!id) return;
      const nextNotes = Object.assign({}, advNotesOf[id] || {});
      if (String(val || '').trim()) nextNotes[qid] = String(val).trim().slice(0, 1000);
      else delete nextNotes[qid];
      advNotesOf[id] = nextNotes;
      const rec = read(id);
      if (Object.keys(nextNotes).length) rec.advisorNotes = nextNotes; else delete rec.advisorNotes;
      write(id, rec);
    };

    function renderPanel() {
      tabFlagBtn.classList.toggle('on', activeTab === 'flagged');
      tabFlagBtn.setAttribute('aria-selected', String(activeTab === 'flagged'));
      tabAllBtn.classList.toggle('on', activeTab === 'all');
      tabAllBtn.setAttribute('aria-selected', String(activeTab === 'all'));
      const curNotes = (pid() && advNotesOf[pid()]) || {};

      if (activeTab === 'flagged') {
        if (!tab1Items.length) {
          panel.replaceChildren(mk('p', 'adv-empty', tr('All questions are currently answered. You can still browse the "All study questions" tab or export a Tally review file for your advisor to double-check.')));
          return;
        }
        const ol = mk('ol', 'adv-list');
        tab1Items.forEach(it => {
          const li = mk('li', 'adv-item' + (it.answered ? ' is-done' : ''));
          const top = mk('div', 'adv-itop');
          const qSpan = mk('b', 'adv-q', it.question);
          const tagCls = it.answered ? 'done' : (it.required ? 'req' : 'opt');
          const tagTxt = it.answered ? tr('Answered') : (it.required ? tr('Needed before test') : tr('To check'));
          top.append(qSpan, mk('span', 'adv-tag ' + tagCls, tagTxt));
          li.append(top);
          li.append(mk('div', 'adv-meta', `${tr('Status')}: ${it.status}`));
          if (it.why) li.append(mk('div', 'adv-why', it.why));
          const noteWrap = mk('div', 'adv-note-row');
          const noteIn = doc.createElement('input');
          noteIn.type = 'text';
          noteIn.className = 'adv-note-in';
          noteIn.placeholder = tr('Advisor note or reply (optional)...');
          noteIn.value = curNotes[it.id] || '';
          noteIn.setAttribute('aria-label', tr('Advisor note for {q}', { q: it.question }));
          noteIn.oninput = () => saveNote(it.id, noteIn.value);
          noteWrap.append(noteIn);
          li.append(noteWrap);
          const jump = mk('button', 'adv-jump', isAdvisorMode ? tr('Answer in Tally') : tr('Answer this question now'));
          jump.type = 'button';
          jump.onclick = () => { d.close(); goto(it.id); };
          li.append(jump);
          ol.append(li);
        });
        panel.replaceChildren(ol);
      } else {
        const filterBar = mk('div', 'adv-pfilters');
        const parts = [['all', tr('All 4 parts')], ['s1', tr('Part 1: Study')], ['s2', tr('Part 2: Question')], ['s3', tr('Part 3: Numbers')], ['s4', tr('Part 4: Blinding')]];
        parts.forEach(([sid, lbl]) => {
          const b = mk('button', 'adv-pf' + (partFilter === sid ? ' on' : ''), lbl);
          b.type = 'button';
          b.onclick = () => { partFilter = sid; renderPanel(); };
          filterBar.append(b);
        });
        const shown = partFilter === 'all' ? allQs : allQs.filter(q => q.section === partFilter);
        const list = mk('div', 'adv-all-list');
        if (!shown.length) {
          list.append(mk('p', 'adv-empty', tr('No questions in this part apply to the current study setup yet.')));
        } else {
          shown.forEach(q => {
            const row = mk('div', 'adv-all-row' + (q.isPending ? ' is-pend' : ''));
            const main = mk('div', 'adv-all-main');
            main.append(mk('div', 'adv-all-q', q.question));
            const ansLine = mk('div', 'adv-all-a', q.answerText ? q.answerText : tr('Not answered yet'));
            main.append(ansLine);
            if (curNotes[q.id]) main.append(mk('div', 'adv-all-note', `${tr('Advisor note')}: ${curNotes[q.id]}`));
            const goBtn = mk('button', 'adv-all-btn', q.isAnswered ? tr('Edit') : tr('Answer'));
            goBtn.type = 'button';
            goBtn.onclick = () => { d.close(); goto(q.id); };
            row.append(main, goBtn);
            list.append(row);
          });
        }
        panel.replaceChildren(filterBar, list);
      }
    }
    tabFlagBtn.onclick = () => { activeTab = 'flagged'; renderPanel(); };
    tabAllBtn.onclick = () => { activeTab = 'all'; renderPanel(); };
    renderPanel();

    const msg = mk('p', 'adv-msg', '');
    msg.setAttribute('role', 'status');
    body.append(msg);

    const foot = mk('div', 'fp-foot');
    const dlRev = mk('button', 'btn primary', isAdvisorMode ? tr('Save advisor reply (.tally-review.json)') : tr('Save Tally review (.tally-review.json)'));
    dlRev.type = 'button'; dlRev.dataset.act = 'advisor-review-save';
    dlRev.onclick = async () => {
      const r = await downloadAdvisorReview(items, isAdvisorMode ? 'advisor-reply' : 'student-request');
      msg.textContent = isAdvisorMode
        ? tr('Saved "{f}". Email this file back to your student to import straight into Tally.', { f: r.fileName })
        : tr('Saved "{f}". Send this file to your advisor so they can answer directly in Tally.', { f: r.fileName });
    };
    const impRev = mk('button', 'btn', tr('Import review file'));
    impRev.type = 'button'; impRev.dataset.act = 'advisor-review-import';
    impRev.onclick = () => {
      pickAndImportAdvisorReview(res => {
        if (!res.ok) { msg.textContent = res.error || tr('Could not import review file.'); return; }
        d.close();
        openAdvisorDialog({ includeCurrent: false, initialBanner: res.summary, mode: res.role === 'student-request' ? 'advisor' : 'student' });
      });
    };
    const dlDocx = mk('button', 'btn', tr('Word (.docx)')); dlDocx.type = 'button'; dlDocx.dataset.act = 'advisor-docx';
    dlDocx.onclick = async () => { await downloadAdvisorDocx(items); msg.textContent = tr('Word handout downloaded.'); };
    const copyBtn = mk('button', 'btn', tr('Copy for email')); copyBtn.type = 'button'; copyBtn.dataset.act = 'advisor-copy';
    copyBtn.onclick = async () => {
      const text = advisorMarkdown(items);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          msg.textContent = tr('Copied. Paste into an email (and attach your .tally-review.json file so your advisor can reply in Tally).');
          return;
        }
      } catch { /* fallback below */ }
      msg.textContent = tr('Use Save Tally review (.tally-review.json) or Word (.docx) to share with your advisor.');
    };
    const keepBtn = mk('button', 'btn ghost', tr('Keep working')); keepBtn.type = 'button'; keepBtn.onclick = () => d.close();
    foot.append(dlRev, impRev, dlDocx, copyBtn, mk('span', 'grow'), keepBtn);

    d.append(head, body, foot);
    d.addEventListener('close', () => d.remove());
    doc.body.append(d);
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }

  /* before the engine starts: a link may name a screen and a field pack (for checks and pictures) */
  function before() {
    if (!root.TrialSession || !TP()) return;
    const want = asked(), pack = want.get('pack'), q = want.get('q');
    if (q === null && pack === null) return;
    if (!P().project()) { const all = P().load().projects, p = all[0] || P().addProject(tr('New experiment'), null); P().open(p.id); }
    const id = pid(); let o = read(id);
    if (own(root.TRIAL_PACKS, pack) && o.pack !== pack) o = Object.assign(read(null), blank(pack));   // another field: its own run
    if (q !== null) { const i = TP().flow().indexOf(q); o = Object.assign(o, { at: i > 0 ? i : 1, history: [], stopped: false, cur: null }); if (i <= 1) o.answers = {}; }
    write(id, o);
  }
  /* after the engine has started: Tally's own window title, and the screen a link asked for */
  function after() {
    doc.title = title;
    const want = asked(); if (want.get('q') === null && want.get('pack') === null) return;
    root.TallyApp.show('questions');
  }
  doc.addEventListener('DOMContentLoaded', before);
  root.addEventListener('DOMContentLoaded', after);

  /* ---- after the last question: the answers go to the project's plan (plan.js shows them as the plan P2 rows, and
     plan-seal.js, result.js and the report read the same fields as before) ---- */
  const endAt = () => TP().flow().indexOf('end');
  const visible = () => !view.hidden;
  const num = v => (v && typeof v === 'object' && !v.nd && /^\s*\d+(\.\d+)?\s*$/.test(String(v.v || '')) && Number(v.v) > 0 ? String(v.v).trim() : null);
  /* what the flow's own chooser picked (TrialChoice.choose, tools/session-tester/choice.js), as plain data: the test
     and everything that changes how it is run. plan.js (the "Your analysis" row), the seal and result.js read this and
     nothing else, so the plan, the analysis and the result name the same test. */
  const chosen = ch => ({
    id: ch.id || '', name: ch.name || '', k: ch.k || 0, follow: ch.follow || null, factors: ch.factors || 'one',
    unsupported: ch.unsupported ? String(ch.unsupported) : '', describe: !!ch.describe || ch.route === 'describe',
    summary: ch.summary || null, start: !!ch.start, blocks: (ch.blocks || []).length, sexWithin: !!ch.sexWithin, log: !!ch.log,
    reps: !!ch.reps, period: !!ch.period, mixed: !!ch.mixed, family: !!ch.family,
    /* several results (choice.js chooseCore, rule decided 11 Nov 2026): the rule across the main results ('holm': one change is enough, Holm;
       'all': every one must change, the intersection-union test) and each result's role, label, measure and own choice, so the plan, the
       Result page and the report run each by its own test (job dead-paths, 6 Dec 2026; new field, rule 8) */
    several: ch.family && Array.isArray(ch.family.items) ? { rule: ch.family.rule === 'all' ? 'all' : 'holm', items: ch.family.items.map(it => ({ role: it.role === 'main' ? 'main' : 'secondary',
      label: String(it.label || ''), name: String(it.name || ''), choice: it.choice && it.choice.id ? chosen(it.choice) : null })) } : null,
    /* what the hand-over (handover.js) reads to build the engine's input (docs/jobs/handover-spec/SPEC.md section 3):
       the second and third question as the chooser names them, each thing allowed for with its role, and the flags of
       the design. `blocks` above stays the count the plan and the seal read. */
    f2: ch.f2 || null, f3: ch.f3 || null,
    blockRoles: (ch.blocks || []).map(b => ({ col: String(b.col), role: b.covariate ? 'covariate' : b.sex ? 'sex' : 'block' })),
    /* a named line against several controls (coxinteraction, icluster): how many controls, and the line's levels, controls first and the line
       last, which the hand-over needs to run the line against each control in turn (job last-routes, 6 Dec 2026; new fields, rule 8) */
    controls: Number.isInteger(ch.controls) ? ch.controls : null, f2names: Array.isArray(ch.f2names) ? ch.f2names.map(String) : null,
    cluster: !!ch.cluster, inTurn: !!ch.inTurn, slope: !!ch.slope, sexSpread: !!ch.sexSpread,
    recognisable: ch.recognisable === undefined || ch.recognisable === null ? null : !!ch.recognisable,
    /* the value one column is held against (question n_fixed; the one-sample tests), which the hand-over gives the engine */
    fixed: typeof ch.fixed === 'number' && Number.isFinite(ch.fixed) ? ch.fixed : null,
    /* the expected share as typed, in parts (question n_share, yes first; the exact binomial test): the hand-over gives the engine
       parts[0] / sum as options.value (job binomial-chisq, 30 Nov 2026; new field, rule 8) */
    expectedParts: Array.isArray(ch.parts) && ch.parts.length >= 2 && ch.parts.every(v => typeof v === 'number' && Number.isFinite(v) && v > 0) ? ch.parts.slice() : null,
  });
  /* the fields plan.js, plan-seal.js and result.js read, from what the flow knows; null if the flow cannot say yet */
  function planFields() {
    const T = TP(), st = T.state(), A = st.answers, on = new Set(T.shownIds()), parts = T.parts(), about = T.about(), d = T.design();
    const out = {}, W = (about.pack && about.pack.words) || {};
    let c = null; try { c = T.context(); } catch { c = null; }
    let f = null; try { f = T.outsideFacts(); } catch { f = null; }
    out.org = about.pack && (about.pack.id !== NEUTRAL || (A.n_domain && A.n_domain.id)) ? about.pack.name : '';   // neutral without a domain overlay names nothing the user works with
    out.subject = W.subject || ''; out.subjects = W.subjects || '';
    /* the field's word for what holds the units (a class of pupils, a pot of plants), so the plan, the sizing and the report say it, never
       "cage" (plan-novice l6h, 10 Dec 2026); only when the word list names one, so a word set elsewhere is never blanked */
    const hw = String(W.holder || '').replace(/\s+/g, ' ').trim().slice(0, 40), hws = String(W.holders || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (hw) { out.holder = hw; if (hws) out.holders = hws; }
    out.sex = d.nf && d.nm ? 'both' : d.nf ? 'female' : d.nm ? 'male' : '';
    out.goal = about.aim || '';
    const m = about.main || (c && c.measure) || null;
    out.measure = m ? m.label : ''; out.unit = m && m.unit ? m.unit : ''; out.when = '';
    /* a typed number of a choice (the option id 'pct' or 'n' with its text), as the plain number it is, else null */
    const typedNum = (q, ...ids) => { const v = on.has(q) && A[q] && ids.includes(A[q].id) ? String(A[q].text == null ? '' : A[q].text).trim() : ''; return /^\d+(\.\d+)?$/.test(v) && Number(v) > 0 ? v : null; };
    /* r_smallest_dead (deaths out of 100 that matter, or the event named there) is the smallest change for proportions and survival (plan-novice M2, 10 Dec 2026) */
    out.smallest = (on.has('r_smallest') && num(A.r_smallest)) || typedNum('r_smallest_dead', 'n') || '?';
    /* the share with the event in the comparison group, from the earlier numbers (s_e_dead) or the guess (s_e_dead_guess): the sample-size page's p1 */
    out.flowP1 = typedNum('s_e_dead', 'pct') || typedNum('s_e_dead_guess', 'pct') || '';
    /* what the earlier study printed, read once (s_e_mean, s_e_pm, s_e_pmkind, s_e_n) so the sample-size page never asks again; pmkind is sd, se, none or ns */
    out.earlier = { mean: on.has('s_e_mean') ? num(A.s_e_mean) : null, pm: on.has('s_e_pm') ? num(A.s_e_pm) : null,
      pmkind: on.has('s_e_pmkind') && A.s_e_pmkind && typeof A.s_e_pmkind.id === 'string' ? A.s_e_pmkind.id : '', n: on.has('s_e_n') ? num(A.s_e_n) : null };
    /* the losses expected before the end (question s_loss, or inferred from s_drop + total n): a percentage, or 'ns' for Not sure (the page then uses 10% and says so) */
    const lossInf = !(on.has('s_loss') && A.s_loss) && T.inferredLoss ? T.inferredLoss() : null;
    out.flowLoss = on.has('s_loss') && A.s_loss
      ? (A.s_loss.nd || A.s_loss.id === 'ns' || A.s_loss.id === 'nd' ? 'ns' : (typedNum('s_loss', 'pct', 'n') || num(A.s_loss) || ''))
      : lossInf ? (lossInf.none ? '' : lossInf.nd ? 'ns' : (lossInf.v || '')) : '';
    /* the earlier results the design was given (s_e_mean, s_e_pm marked SD), for the plan's sample-size line and its page (Daniel, 8 Dec 2026:
       "Sample size: Not answered yet" though the total, mean, SD and smallest difference were answered); an SE is never taken for an SD */
    out.earlierMean = (on.has('s_e_mean') && num(A.s_e_mean)) || '';
    out.earlierSd = on.has('s_e_pm') && A.s_e_pmkind && A.s_e_pmkind.id === 'sd' ? num(A.s_e_pm) || '' : '';   /* shown on the plan only: the sample-size page asks its own spread, as before */
    /* the sides by the names the user typed, where the flow holds them: "Some get something else instead" is typed on
       o_amounts, and the engine's own word for that side is the neutral "the other thing" */
    const else3 = on.has('o_amounts') && A.o_amounts && A.o_amounts.id === 'others' ? String(A.o_amounts.text || '').replace(/\s+/g, ' ').trim() : '';
    out.groups = c && Array.isArray(c.sideNames) && c.sideNames.length >= 2 ? c.sideNames.map(x => (String(x[1]) === 'the other thing' && else3 ? else3 : String(x[1]))) : [];
    out.total = Number.isInteger(d.n) && d.n > 0 ? d.n : null;
    out.given = typeof A.o_given === 'string' && on.has('o_given') ? A.o_given : '';
    /* the user's own word for one of the places (question s_place_word), so the allocation list, the layout and the seal say it (plan-novice L4b, 10 Dec 2026) */
    const pw = A.s_place_word;   /* a tapped word (its id), the typed one (Something else), none for the pack's word or Not sure; an older run saved a string */
    out.placeWord = on.has('s_place_word') ? (typeof pw === 'string' ? pw : pw && typeof pw === 'object' && typeof pw.id === 'string' ? (pw.id === 'other' ? String(pw.text || '') : ['pack', 'ns', 'nd'].includes(pw.id) ? '' : pw.id) : '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    const h = (f && f.holders) || {};
    out.share = h.shared ? 'yes' : h.alone ? 'no' : (d.grouped ? 'yes' : 'unknown');
    /* the {many} in one {holder}: the person's own number (o_per_holder) when answered; with no holders, the {many} mixed into one sample
       (s_pool_n); else n / holders or the pack's default (plan-novice l4l: the seal and the allocation read a.per) */
    const whole = v => (v && Number.isInteger(Number(v)) && Number(v) >= 1 ? String(Number(v)) : '');
    const ownPer = (on.has('o_per_holder') && whole(num(A.o_per_holder))) || (!d.grouped && on.has('s_pool_n') && A.s_pool_any && A.s_pool_any.id === 'yes' && whole(num(A.s_pool_n))) || '';
    out.per = ownPer || (h.per ? String(h.per) : ''); out.whole = d.unitsShared ? 'yes' : 'no';
    const n0 = parts.study.length, n1 = parts.question.length;
    out.flow = {
      pack: st.pack, version: st.ver || '',
      rows: { work: parts.study, question: parts.question, groups: parts.plan.slice(n0 + n1) },
      choice: c && c.choice ? chosen(c.choice) : null,
      answers: JSON.parse(JSON.stringify(A)),
    };
    /* the first side ("what the others get") is a group the user named only when they typed its name; a choice such as "The usual
       treatment or condition" is a description, never a group of the datasheet, so a plan of each against it compares every pair
       instead (walk-fix-a, P5 of the machine walk, 29 Nov 2026; independent.js planCompares) */
    const typed = q => (on.has(q) && A[q] && typeof A[q].text === 'string' ? A[q].text.trim() : '');
    if (out.flow.choice) out.flow.choice.controlNamed = !!(typed('o_usual') || (A.o_usual_replace && A.o_usual_replace.id === 'other' && typed('o_usual_replace')));
    return out;
  }
  function handOver() {
    const p = P().project(); if (!p || p.plan.sealed) return;
    if (pid() !== held) TP().reopen();   // the engine holds this project's run before it is read
    let f = null; try { f = planFields(); } catch { f = null; }
    if (!f) return;
    if (!f.earlierSd) delete f.earlierSd; if (!f.earlierMean) delete f.earlierMean;
    if (!f.flowP1) delete f.flowP1; if (!f.flowLoss) delete f.flowLoss; if (!f.placeWord) delete f.placeWord;
    if (p.plan.answers.pageSet && p.plan.answers.pageSet.smallest) delete f.smallest;   /* a smallest difference set on the sample-size page (typed or from a table) is not put back to the flow's */
    if (!f.earlier || (f.earlier.mean === null && f.earlier.pm === null && f.earlier.n === null)) delete f.earlier;
    Object.assign(p.plan.answers, f); P().save();
  }
  /* "Use {n} {many} per group" on the sample size page (plan-seal.js): the number chosen there becomes the plan's own
     number, so the Plan page never says 12 a side under Your groups and 6 per group under Sample size (job field-words,
     fault 10 of docs/jobs/trial-walk/FAULTS.md, 3 Dec 2026). Only the plain design is changed: equal groups of single
     subjects, none sharing a holder, no other unit, no split by sex or by a typed number; there the answer "How many in all"
     (o_about) is n times the number of groups. Anything else is left as answered (false), and a sealed plan never changes. */
  function perGroup(n) {
    const p = P().project(), T = TP();
    if (!p || p.plan.sealed || !T || !T.design || !Number.isInteger(n) || n < 2) return false;
    if (pid() !== held) T.reopen();
    const st = T.state(), A = st.answers, ab = A.o_about, d = T.design(), g = Array.isArray(p.plan.answers.groups) ? p.plan.answers.groups.length : 0;
    if (!ab || typeof ab !== 'object' || Array.isArray(ab) || g < 2 || !(d.n > 0) || d.n % g) return false;
    if (d.cross || d.byUnit || d.placeLv || d.grouped || d.nf || d.nm || (A.o_split && A.o_split.id === 'other')) return false;
    if (d.n === n * g) return true;
    A.o_about = Object.assign({}, ab, { n: typeof ab.n === 'number' ? n * g : String(n * g) });
    root.TRIAL_HOST.save(st);
    handOver();
    return true;
  }
  /* the chosen number back into the flow's total for every design (plan-novice M2, 10 Dec 2026): the total of units the study starts with
     (n per group times the groups, or the pairs or subjects of a one-group design). Holders and splits are left as answered (false). */
  function chosenTotal(total) {
    const p = P().project(), T = TP();
    if (!p || p.plan.sealed || !T || !T.design || !Number.isInteger(total) || total < 2) return false;
    if (pid() !== held) T.reopen();
    const st = T.state(), A = st.answers, ab = A.o_about, d = T.design();
    if (!ab || typeof ab !== 'object' || Array.isArray(ab) || !(d.n > 0)) return false;
    if (d.cross || d.byUnit || d.placeLv || d.grouped || d.nf || d.nm || (A.o_split && A.o_split.id === 'other')) return false;
    if (d.n === total) return true;
    A.o_about = Object.assign({}, ab, { n: typeof ab.n === 'number' ? total : String(total) });
    root.TRIAL_HOST.save(st);
    handOver();
    return true;
  }
  /* on the engine's own end screen (trial words), Tally shows the plan instead */
  function atEnd() { if (held && visible() && TP().state().at >= endAt()) { handOver(); root.TallyApp.show('plan'); return true; } return false; }

  /* UX enhancer for guided screens: hover (i) cross-field examples on o_measures, clear ordering on o_cross,
     extra dose/level hint on o_usual, and one-click auto-advance on pure single-choice questions inside #rpanel */
  const MEAS_HINTS = [
    ['amount', /\ban amount or (?:a )?size\b/i, 'Measured quantity (continuous scale)', 'Any measurement on a numeric scale, including time or age.', [
      ['Biology / Ecology', 'Age at death / lifespan (days), body weight (g), wing length (mm), leaf area (cm\u00b2)'],
      ['Medicine / Lab', 'Blood pressure (mmHg), glucose (mmol/L), enzyme activity (U/mL), optical density (OD)'],
      ['Behaviour / Physics', 'Reaction time (ms), distance travelled (m), force (N), temperature (\u00b0C)'],
    ]],
    ['amount2', /\ba second amount or (?:a )?size\b/i, 'A second measured quantity', 'Use when you recorded a second continuous measurement on the same subjects.', [
      ['Examples', 'Calf muscle weight alongside tibia length; final weight alongside baseline weight; yield alongside height'],
    ]],
    ['count', /\ba count\b/i, 'Count of whole items', 'Whole-number counts of discrete events or items per subject or plot. (For age or lifespan in days, choose "An amount or a size".)', [
      ['Biology / Ecology', 'Number of eggs laid, offspring born, species per quadrat, visits per hour'],
      ['Microbiology / Lab', 'Colonies per plate (CFU), cells per field of view, mutations per sample'],
    ]],
    ['score', /\ba score or (?:a )?rating\b/i, 'Ordered score or rating', 'Ranked or rubric scale where higher means more, without equal physical intervals.', [
      ['Clinical / Lab', 'Pain score (0 to 10), tumour grade (I to IV), pathology severity score'],
      ['Social / Survey', 'Likert agreement rating (1 to 5), plant damage index (0 to 4)'],
    ]],
    ['kind', /\ba kind or (?:a )?category\b/i, 'Named category (unordered)', 'Groups or types with no numeric order between them.', [
      ['Examples', 'Blood group (A, B, AB, O), habitat type, species identity, colour morph'],
    ]],
    ['yesno', /\byes or no\b/i, 'Binary outcome (two states)', 'Each subject falls into one of two outcomes.', [
      ['Examples', 'Survived vs died, germinated vs did not germinate, infected vs uninfected, responded vs did not'],
    ]],
    ['time', /\ba time until\b/i, 'Time to event (survival analysis)', 'Use when you followed subjects until an event happened and some had not reached it by the end (censored).', [
      ['Biology / Medicine', 'Time to death with some still alive at study end, time to relapse, time to germination'],
      ['Note', 'If every subject reached the end (no censored subjects), "An amount or a size" also works for comparing average lifespan.'],
    ]],
  ];
  let qPop = null;
  function hideQPop() { if (qPop) { qPop.remove(); qPop = null; } }
  function showQPop(anchor, titleTxt, desc, rows) {
    hideQPop();
    const box = doc.createElement('div'); box.className = 'lpop'; box.setAttribute('role', 'tooltip');
    const h = doc.createElement('div'); h.className = 'lpop-h'; h.textContent = titleTxt;
    const p = doc.createElement('p'); p.className = 'lpop-p'; p.textContent = desc;
    box.append(h, p);
    if (rows && rows.length) {
      const dl = doc.createElement('dl'); dl.className = 'lpop-dl';
      for (const [k, v] of rows) {
        const dt = doc.createElement('dt'); dt.textContent = k;
        const dd = doc.createElement('dd'); dd.textContent = v;
        dl.append(dt, dd);
      }
      box.append(dl);
    }
    doc.body.append(box); qPop = box;
    const r = anchor.getBoundingClientRect(), w = box.offsetWidth || 360, hh = box.offsetHeight || 160;
    const vw = root.innerWidth || 1280, vh = root.innerHeight || 800;
    const panel = anchor.closest && anchor.closest('#rpanel');
    const pr = panel ? panel.getBoundingClientRect() : null;
    let left;
    if (pr) {
      left = pr.left >= w + 20 ? pr.left - w - 12 : Math.min(vw - w - 8, pr.right + 12);
    } else {
      left = r.left - w - 10;
      if (left < 8) left = Math.min(vw - w - 8, r.right + 10);
    }
    const top = Math.max(8, Math.min(vh - hh - 8, r.top - 12));
    box.style.left = Math.round(left) + 'px'; box.style.top = Math.round(top) + 'px';
  }
  /* ---- 4-part top progress bar, calm section transition banner, and fixed 3-layer right-hand Guide Card + dynamic SVG diagrams ---- */
  const escSvg = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const GUIDE_SECS = [
    { id: 's1', n: 1, title: 'Your study', intro: 'Part 1 of 4: Your study. Describe what you are studying, what you will measure, and what changes between groups.' },
    { id: 's2', n: 2, title: 'Your question', intro: 'Part 2 of 4: Your question. Now we clarify what you want to compare and what baseline traits to adjust for.' },
    { id: 's3', n: 3, title: 'Numbers & size', intro: 'Part 3 of 4: Numbers & study size. Next we cover housing, earlier numbers, and how many subjects you need.' },
    { id: 's4', n: 4, title: 'Running & blinding', intro: 'Part 4 of 4: Running, randomisation & blinding. Last, we set up fair allocation, coded labels, and welfare rules.' },
  ];
  const GUIDE_SUB = {
    s_e_mean: 'Earlier data', s_e_pm: 'Earlier data', s_e_pmkind: 'Earlier data', s_e_n: 'Earlier data', s_e_dead: 'Earlier data',
    o_about: 'Your study size', r_smallest: 'Target effect', s_drop: 'Dropouts & losses', s_picture: 'Layout & power',
    o_together: 'Housing & units', o_per_holder: 'Pseudoreplication', o_reach: 'Pseudoreplication', s_groupmeas: 'Experimental unit',
    s_prep_who: 'Preparation', s_lot: 'Preparation', s_giver: 'Dosing & feeding',
    s_mday: 'Measuring', s_mtime: 'Measuring', s_mplace: 'Measuring', s_morder: 'Randomisation',
    r_pick: 'Randomisation', r_conceal: 'Blinding', r_codes: 'Blinding', r_carers: 'Blinding', r_analyst: 'Blinding',
    r_leave: 'Welfare & endpoints', r_removed: 'Welfare & endpoints', r_removed_data: 'Welfare & endpoints', s_checks: 'Welfare & endpoints',
    r_other_excl: 'Exclusions', r_excl_link: 'Exclusions',
  };
  const FORM_OPT_EXAMPLES = {
    food: {
      topic: 'Diet replacement',
      ask: 'A different diet that replaces one ingredient with another so both diets stay balanced.',
      example: 'Example: Adding 5% extra protein to the test chow and removing 5% wheat starch or flour, so both diets have the same total calories and texture.',
      why: 'Balancing calories and texture ensures any change in body weight comes from protein itself rather than extra energy intake or taste.',
    },
    mixed: {
      topic: 'Added to food',
      ask: 'Mixing a compound, supplement, or ingredient directly into the regular diet.',
      example: 'Example: Mixing 5% sugar or a vitamin supplement into standard chow, while comparison animals eat the same standard chow without it.',
      why: 'Because animals in the same cage share one food hopper, Tally will also check housing so your statistics treat the cage as the experimental unit.',
    },
    add_water: {
      topic: 'Added to water',
      ask: 'Dissolving a substance in the drinking water.',
      example: 'Example: Dissolving 10% sucrose or a drug into drinking water bottles, while comparison animals drink plain water from the same source.',
      why: 'When a cage shares one water bottle, all animals in that cage share the treatment, so the cage is the independent experimental unit.',
    },
    pill: {
      topic: 'Tablet or supplement',
      ask: 'Giving an oral dose, tablet, capsule, or gavage directly to each individual.',
      example: 'Example: Daily oral gavage of compound X dissolved in oil, while controls receive an equal volume of plain oil vehicle by gavage.',
      why: 'Giving each individual its own measured dose keeps individuals independent even when housed together, and matching gavage handling avoids stress bias.',
    },
    inj: {
      topic: 'Injection',
      ask: 'Delivering a drug, peptide, vaccine, or suspension by injection.',
      example: 'Example: Resuspending bacteria or drug A in sterile saline for injection, while comparison animals receive a matching sterile saline injection.',
      why: 'Giving a vehicle (saline) control separates the effect of the active substance from the physical stress and fluid volume of the injection.',
    },
    live: {
      topic: 'Live microbes or cells',
      ask: 'Giving live bacteria, yeast, probiotics, or cells.',
      example: 'Example: Suspending live L. rhamnosus in sterile broth or saline, while comparison animals receive the sterile broth or saline without live cells.',
      why: 'Using sterile carrier alone (or a heat-killed control) proves that any change is caused by the live organism rather than the suspension liquid.',
    },
    drug: {
      topic: 'Drug or compound in medium',
      ask: 'Adding a soluble compound, inhibitor, or drug directly into the culture medium.',
      example: 'Example: Treating cells with 10 uM compound X dissolved in DMSO, while control wells receive the exact same percentage of DMSO alone.',
      why: 'A solvent-matched (vehicle) control ensures cell viability changes come from your drug, not from DMSO toxicity.',
    },
    knock: {
      topic: 'Gene knockdown or knockout',
      ask: 'Switching off or knocking down a target gene (such as siRNA, shRNA, or CRISPR).',
      example: 'Example: Transfecting wells with siRNA targeting TP53, while control wells receive a non-targeting scrambled siRNA in the same transfection reagent.',
      why: 'Transfection itself stresses cells, so a non-targeting control is essential to separate gene effects from reagent toxicity.',
    },
    temp: {
      topic: 'Temperature condition',
      ask: 'Comparing samples or cultures held at different temperatures.',
      example: 'Example: Holding control cultures at 37 °C vs heat shock at 42 °C, or running a chemical reaction at 20 °C vs 60 °C.',
      why: 'Because every sample in one incubator or water bath shares that temperature, Tally checks whether replicates are truly independent.',
    },
    hypoxia: {
      topic: 'Oxygen or CO2 level',
      ask: 'Comparing cells grown under different incubator gas settings (such as normoxia vs hypoxia).',
      example: 'Example: Standard 21% O2 (5% CO2) vs 1% O2 hypoxic chamber.',
      why: 'Plates sharing one hypoxic chamber share that chamber environment, so Tally helps you avoid confounding chamber with treatment.',
    },
    light: {
      topic: 'Light cycle, photoperiod, or UV',
      ask: 'Comparing different light schedules, wavelengths, or UV exposure levels.',
      example: 'Example: Continuous dark vs 12 h light / 12 h dark photoperiod, or untreated vs UV-irradiated plates.',
      why: 'Recording the exact light condition lets Tally balance shelf positions and capture light settings in your Methods.',
    },
    media_env: {
      topic: 'Media composition, pH, or serum',
      ask: 'Changing base media components such as serum percentage, glucose, or buffering pH.',
      example: 'Example: Complete 10% FBS medium vs serum-starved 0.5% FBS medium, or pH 7.4 vs pH 6.8.',
      why: 'Clarifying what changed in the base medium keeps the control group clear and reproducible.',
    },
    reagent: {
      topic: 'Catalyst or reagent',
      ask: 'Testing a new or modified catalyst, reagent, or additive in your reaction.',
      example: 'Example: Comparing a Pd/C catalyst against your standard catalyst under identical temperature and solvent.',
      why: 'Keeping solvent, temperature, and batch uniform isolates the true effect of the reagent.',
    },
    solvent: {
      topic: 'Solvent comparison',
      ask: 'Comparing reaction outcomes across different solvents.',
      example: 'Example: Running the same synthesis in ethanol vs DMSO vs water.',
      why: 'Naming the solvent lets Tally label each group clearly and check whether runs share batches.',
    },
    method: {
      topic: 'Method or procedure',
      ask: 'Comparing two laboratory procedures, protocols, or synthesis routes.',
      example: 'Example: Microwave heating vs conventional reflux, or sonication vs mechanical stirring.',
      why: 'Randomising the run order prevents instrument warm-up or drift from favouring one method.',
    },
    gas: {
      topic: 'Growing conditions',
      ask: 'Changing environmental conditions such as incubator oxygen, CO2, humidity, or temperature.',
      example: 'Example: Comparing standard incubator settings against hypoxia (1% O2) or heat shock (42 \u00b0C).',
      why: 'Plates or containers sharing one chamber share that environment, so Tally checks independence.',
    },
    proc: {
      topic: 'Procedure or exposure',
      ask: 'Applying a brief physical exposure, clinical procedure, or protocol step to one group.',
      example: 'Example: Comparing a new surgical or lab protocol against standard care, or heat stress vs control.',
      why: 'Describing the control procedure (such as sham or standard care) separates procedure stress from the active effect.',
    },
    env: {
      topic: 'Rearing or growing environment',
      ask: 'Changing environmental conditions where subjects live or grow (such as light, humidity, or chamber settings).',
      example: 'Example: High vs low humidity chambers, shade cloth vs full sun, or altered photoperiod.',
      why: 'Subjects sharing one chamber, box, or plot share that environment, so the container or plot is the experimental unit.',
    },
    teach: {
      topic: 'Teaching approach',
      ask: 'Comparing a new teaching method or curriculum against usual classroom instruction.',
      example: 'Example: Spaced retrieval practice vs standard lecture review across parallel classes.',
      why: 'When a whole class receives the same teaching method, pupils in one class are clustered and Tally accounts for class-level clustering.',
    },
    support: {
      topic: 'Extra support or materials',
      ask: 'Providing additional learning resources, tutoring, or study guides to one group.',
      example: 'Example: Weekly peer tutoring or worked-example booklets vs standard class materials.',
      why: 'Checking whether support is given individually or to whole classes keeps your sample size and test honest.',
    },
    class: {
      topic: 'Class setting change',
      ask: 'Changing classroom structure such as group size, seating, or schedule.',
      example: 'Example: Smaller seminar groups vs standard class size, or morning vs afternoon sessions.',
      why: 'Because all students in a class share the same teacher and room, Tally treats the class or accounts for clustering properly.',
    },
    dose: {
      topic: 'Drug or clinical dose',
      ask: 'Testing a new medication, compound, or dose level against placebo or standard care.',
      example: 'Example: 10 mg daily drug X vs matching placebo tablet, or low dose vs high dose.',
      why: 'Matching placebo appearance and dosing schedule prevents expectation effects from biasing outcomes.',
    },
    diet: {
      topic: 'Diet change',
      ask: 'Comparing two complete diets or nutritional plans.',
      example: 'Example: Mediterranean diet plan vs standard dietary advice, or high-protein vs standard feed.',
      why: 'Naming the diet clearly lets Tally set accurate group labels and check whether containers share food.',
    },
    exercise: {
      topic: 'Exercise programme',
      ask: 'Comparing a structured physical training or rehabilitation programme against usual activity.',
      example: 'Example: 8 weeks of supervised resistance training vs standard mobility advice.',
      why: 'Recording whether training runs in groups or individually ensures clustering and adherence are captured.',
    },
    device: {
      topic: 'Device or implant',
      ask: 'Comparing a medical device, wearable, or implant against standard care or sham device.',
      example: 'Example: Active stimulation device vs inactive sham device, or new stent vs standard stent.',
      why: 'Clarifying the comparator ensures outcomes reflect the device rather than extra clinical attention.',
    },
    field: {
      topic: 'Voltage, current, or field strength',
      ask: 'Varying an electrical, magnetic, optical, or acoustic field applied to samples.',
      example: 'Example: Testing 0 V vs 5 V vs 10 V, or comparing two magnetic field strengths.',
      why: 'Randomising run order prevents instrument drift or heating from mimicking a field effect.',
    },
    material: {
      topic: 'Material or preparation',
      ask: 'Comparing different alloys, substrates, coatings, or fabrication preparations.',
      example: 'Example: Annealed vs unannealed samples, or coated vs uncoated wafers.',
      why: 'Checking whether specimens come from separate batches prevents batch variation from confounding material differences.',
    },
    setting: {
      topic: 'Apparatus or process setting',
      ask: 'Varying a machine parameter, calibration setting, or operating speed.',
      example: 'Example: Changing laser power, flow rate, cure pressure, or spindle speed.',
      why: 'Randomising the run order keeps gradual calibration drift separate from your setting change.',
    },
    feed: {
      topic: 'Fertiliser or nutrient feed',
      ask: 'Applying a nutrient, fertiliser, or biostimulant to treated plants.',
      example: 'Example: High-nitrogen liquid feed vs standard water or base nutrient solution.',
      why: 'When plants in one tray or plot share irrigation, Tally treats the shared plot or tray as the independent unit.',
    },
    water: {
      topic: 'Watering or irrigation treatment',
      ask: 'Varying watering regime or adding a soluble treatment to irrigation water.',
      example: 'Example: Drought stress (50% field capacity) vs well-watered controls, or salinity treatment.',
      why: 'Pots sharing one watering tray share water, so Tally checks independence across trays and blocks.',
    },
    spray: {
      topic: 'Foliar spray',
      ask: 'Spraying a compound, elicitor, or protectant onto plant leaves.',
      example: 'Example: Spraying salicylic acid in 0.05% Tween-20 vs spraying 0.05% Tween-20 carrier alone.',
      why: 'A carrier-only spray control ensures leaf responses come from the active compound, not the surfactant or spray droplet stress.',
    },
    soil: {
      topic: 'Soil or compost substrate',
      ask: 'Growing plants in different soil mixes, composts, or amendments (such as biochar).',
      example: 'Example: Standard potting mix vs potting mix amended with 5% biochar.',
      why: 'Mixing and assigning pots randomly across benches avoids light or airflow gradients biasing one substrate.',
    },
    cond: {
      topic: 'Task or experimental condition',
      ask: 'Comparing participants across two or more cognitive, behavioural, or environmental tasks.',
      example: 'Example: High cognitive load vs low load, or quiet room vs background noise.',
      why: 'Counterbalancing or randomising condition order prevents practice and fatigue effects from confounding results.',
    },
    msg: {
      topic: 'Message, framing, or visual cue',
      ask: 'Comparing how different wording, visuals, or prompts affect responses or choices.',
      example: 'Example: Gain-framed health message vs loss-framed message vs neutral control text.',
      why: 'Keeping length and layout matched isolates the effect of the message framing itself.',
    },
    take: {
      topic: 'Drink, food, or consumable',
      ask: 'Giving participants a consumable (such as caffeine, a drink, or supplement) vs placebo.',
      example: 'Example: 200 mg caffeine drink vs taste-matched decaffeinated control drink.',
      why: 'Taste-matched blinding prevents placebo expectations from shifting reaction time or ratings.',
    },
    recipe: {
      topic: 'Formulation or concentration',
      ask: 'Varying the formula ratio, polymer percentage, or crosslinker concentration.',
      example: 'Example: 4% vs 8% silk fibroin hydrogel, or varying crosslinker ratio.',
      why: 'Preparing independent batches per formulation ensures batch-to-batch variance is measured honestly.',
    },
    added: {
      topic: 'Material additive',
      ask: 'Incorporating an additive, nanoparticle, or filler into a base material.',
      example: 'Example: Adding 2% graphene or antimicrobial peptide to a base scaffold vs unmodified base scaffold.',
      why: 'Testing unmodified base material prepared identically isolates the additive effect.',
    },
    process: {
      topic: 'Processing route',
      ask: 'Comparing fabrication or curing steps such as sonication time, heat treatment, or freeze-drying.',
      example: 'Example: 30 s vs 90 s sonication, or methanol annealing vs water annealing.',
      why: 'Randomising testing order keeps instrument drift separate from processing differences.',
    },
    leaf: {
      topic: 'Treated leaves',
      ask: 'Coating or dipping host leaves with a test substance before feeding larvae.',
      example: 'Example: Mulberry leaves dipped in compound X solution vs leaves dipped in water/carrier alone.',
      why: 'Larvae sharing one rearing tray share treated leaves, so Tally accounts for tray-level clustering.',
    },
    prog: {
      topic: 'Training or intervention programme',
      ask: 'Comparing a structured programme or protocol against usual practice or an alternative.',
      example: 'Example: 6-week sprint interval programme vs steady endurance training.',
      why: 'Checking whether athletes train in teams or individually ensures team clustering is handled accurately.',
    },
    supp: {
      topic: 'Sports supplement or nutrition',
      ask: 'Comparing a nutritional ergogenic aid against a taste-matched placebo.',
      example: 'Example: Creatine or beetroot juice vs matched placebo drink.',
      why: 'Double-blinding is vital in sports science because belief alone measurably shifts effort and power output.',
    },
    kit: {
      topic: 'Equipment or kit change',
      ask: 'Comparing two pieces of equipment, footwear, or setups.',
      example: 'Example: Carbon-plated shoes vs standard trainers in a counterbalanced crossover.',
      why: 'Randomising which equipment comes first removes warm-up and fatigue bias.',
    },
    price: {
      topic: 'Price, offer, or discount',
      ask: 'Testing different pricing tiers, promotions, or discount structures.',
      example: 'Example: Standard pricing vs 15% introductory offer across randomly assigned customer cohorts.',
      why: 'Random assignment across cohorts stops day-of-week or seasonal trends from skewing conversion.',
    },
    campaign: {
      topic: 'Campaign, message, or UX variant',
      ask: 'Running an A/B test comparing two designs, layouts, or campaigns.',
      example: 'Example: New checkout layout (Variant B) vs current live layout (Control A).',
      why: 'Pre-specifying your sample size and avoiding early peeking prevents false-positive winners.',
    },
    policy: {
      topic: 'Policy or process change',
      ask: 'Comparing a new operational process or policy against current standard practice.',
      example: 'Example: New onboarding workflow vs existing workflow across sites or teams.',
      why: 'When whole sites or teams adopt the policy together, the site or team is the independent unit.',
    },
    prompt: {
      topic: 'Survey framing or prompt',
      ask: 'Testing how different survey questions, nudges, or information sheets shift attitudes or choices.',
      example: 'Example: Providing local impact statistics vs standard wording in a randomised survey.',
      why: 'Randomising participants directly prevents demographic imbalance between arms.',
    },
    design: {
      topic: 'Material, coating, or design change',
      ask: 'Comparing an engineered part revision, coating, or geometry against the baseline design.',
      example: 'Example: Revised bracket geometry vs baseline part tested to failure.',
      why: 'Accounting for manufacturing lot or batch prevents raw-material differences from masquerading as design gains.',
    },
    manip: {
      topic: 'Field habitat or plot manipulation',
      ask: 'Applying an ecological manipulation across experimental field plots or sites.',
      example: 'Example: Grazing exclosure fences vs open grazed plots across replicated field blocks.',
      why: 'Sub-samples taken inside one plot share microclimate and soil, so the plot is the true experimental unit.',
    },
    add: {
      topic: 'Nutrient, exclusion, or disturbance',
      ask: 'Adding a nutrient or applying a controlled disturbance across plots or mesocosms.',
      example: 'Example: Nitrogen addition plots vs untreated control plots across 6 field blocks.',
      why: 'Blocking by site or slope removes spatial environmental noise and boosts power.',
    },
    antibiotic: {
      topic: 'Antibiotic, drug, or compound',
      ask: 'Testing an antimicrobial or chemical compound on microbial cultures.',
      example: 'Example: MIC concentration series of compound X in broth vs solvent vehicle control.',
      why: 'Biological replicates started from separate colonies are independent; technical wells from one tube are not.',
    },
    media: {
      topic: 'Growth medium or nutrient',
      ask: 'Comparing microbial growth across different media recipes or carbon sources.',
      example: 'Example: Minimal M9 medium + glucose vs rich LB broth.',
      why: 'Recording independent flasks or plates separately from technical replicates prevents inflated sample size.',
    },
  };
  function guideDiagram(kind, ctx) {
    const sub = escSvg(ctx.subject), subs = escSvg(ctx.subjects), h1 = escSvg(ctx.holder), hs = escSvg(ctx.holders);
    const giv = escSvg(ctx.givenShort), ctrl = escSvg(ctx.ctrlShort);
    const svgStart = (w, h, lbl) => `<svg class="gd-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${escSvg(lbl)}" font-family="system-ui, -apple-system, Segoe UI, sans-serif">`;
    if (kind === 'pseudo') {
      return svgStart(360, 152, 'Pseudoreplication: shared container equals one unit')
        + `<rect x="4" y="6" width="166" height="140" rx="8" fill="#fef2f2" stroke="#fca5a5"/>`
        + `<text x="87" y="24" text-anchor="middle" font-size="11" font-weight="700" fill="#991b1b">Shared ${h1} = 1 unit</text>`
        + `<rect x="34" y="34" width="106" height="58" rx="6" fill="#ffffff" stroke="#0072B2" stroke-width="2"/>`
        + `<text x="87" y="48" text-anchor="middle" font-size="9.5" fill="#475569">${h1} 1 (shared ${giv})</text>`
        + `<circle cx="58" cy="70" r="8" fill="#0072B2"/><circle cx="87" cy="70" r="8" fill="#0072B2"/><circle cx="116" cy="70" r="8" fill="#0072B2"/>`
        + `<text x="87" y="110" text-anchor="middle" font-size="10" fill="#7f1d1d">3 ${subs} in 1 ${h1}</text>`
        + `<text x="87" y="125" text-anchor="middle" font-size="10" font-weight="600" fill="#991b1b">Average = n of 1 (not 3)</text>`
        + `<rect x="184" y="6" width="172" height="140" rx="8" fill="#f0fdf4" stroke="#86efac"/>`
        + `<text x="270" y="24" text-anchor="middle" font-size="11" font-weight="700" fill="#166534">More ${hs} = more power</text>`
        + `<rect x="196" y="36" width="44" height="54" rx="5" fill="#ffffff" stroke="#0072B2" stroke-width="1.6"/>`
        + `<circle cx="210" cy="68" r="6" fill="#0072B2"/><circle cx="226" cy="68" r="6" fill="#0072B2"/><text x="218" y="49" text-anchor="middle" font-size="8.5" fill="#475569">#1</text>`
        + `<rect x="248" y="36" width="44" height="54" rx="5" fill="#ffffff" stroke="#0072B2" stroke-width="1.6"/>`
        + `<circle cx="262" cy="68" r="6" fill="#0072B2"/><circle cx="278" cy="68" r="6" fill="#0072B2"/><text x="270" y="49" text-anchor="middle" font-size="8.5" fill="#475569">#2</text>`
        + `<rect x="300" y="36" width="44" height="54" rx="5" fill="#ffffff" stroke="#0072B2" stroke-width="1.6"/>`
        + `<circle cx="314" cy="68" r="6" fill="#0072B2"/><circle cx="330" cy="68" r="6" fill="#0072B2"/><text x="322" y="49" text-anchor="middle" font-size="8.5" fill="#475569">#3</text>`
        + `<text x="270" y="110" text-anchor="middle" font-size="10" fill="#14532d">3 separate ${hs}</text>`
        + `<text x="270" y="125" text-anchor="middle" font-size="10" font-weight="600" fill="#166534">3 independent units (n = 3)</text>`
        + `</svg>`;
    }
    if (kind === 'observer') {
      return svgStart(360, 148, 'Avoiding observer bias: confounded vs balanced measuring')
        + `<rect x="4" y="6" width="166" height="136" rx="8" fill="#fef2f2" stroke="#fca5a5"/>`
        + `<text x="87" y="24" text-anchor="middle" font-size="11" font-weight="700" fill="#991b1b">Confounded (unfair)</text>`
        + `<circle cx="48" cy="52" r="8" fill="#475569"/><path d="M36 74c2-8 22-8 24 0" fill="#475569"/><text x="48" y="88" text-anchor="middle" font-size="9" fill="#334155">Person A</text>`
        + `<circle cx="126" cy="52" r="8" fill="#64748b"/><path d="M114 74c2-8 22-8 24 0" fill="#64748b"/><text x="126" y="88" text-anchor="middle" font-size="9" fill="#334155">Person B</text>`
        + `<circle cx="38" cy="108" r="6" fill="#0072B2"/><circle cx="58" cy="108" r="6" fill="#0072B2"/>`
        + `<circle cx="116" cy="108" r="6" fill="#D55E00"/><circle cx="136" cy="108" r="6" fill="#D55E00"/>`
        + `<text x="87" y="130" text-anchor="middle" font-size="9.5" fill="#991b1b">Person and group are mixed up</text>`
        + `<rect x="184" y="6" width="172" height="136" rx="8" fill="#f0fdf4" stroke="#86efac"/>`
        + `<text x="270" y="24" text-anchor="middle" font-size="11" font-weight="700" fill="#166534">Balanced (fair)</text>`
        + `<circle cx="232" cy="52" r="8" fill="#475569"/><path d="M220 74c2-8 22-8 24 0" fill="#475569"/><text x="232" y="88" text-anchor="middle" font-size="9" fill="#334155">Person A</text>`
        + `<circle cx="308" cy="52" r="8" fill="#64748b"/><path d="M296 74c2-8 22-8 24 0" fill="#64748b"/><text x="308" y="88" text-anchor="middle" font-size="9" fill="#334155">Person B</text>`
        + `<circle cx="222" cy="108" r="6" fill="#0072B2"/><circle cx="242" cy="108" r="6" fill="#D55E00"/>`
        + `<circle cx="298" cy="108" r="6" fill="#0072B2"/><circle cx="318" cy="108" r="6" fill="#D55E00"/>`
        + `<text x="270" y="130" text-anchor="middle" font-size="9.5" fill="#166534">Each person measures both groups</text>`
        + `</svg>`;
    }
    if (kind === 'random') {
      return svgStart(360, 148, 'Randomised shelf placement vs clustered placement')
        + `<rect x="4" y="6" width="166" height="136" rx="8" fill="#fef2f2" stroke="#fca5a5"/>`
        + `<text x="87" y="24" text-anchor="middle" font-size="11" font-weight="700" fill="#991b1b">Clustered (shelf bias)</text>`
        + `<line x1="20" y1="68" x2="154" y2="68" stroke="#94a3b8" stroke-width="2"/>`
        + `<rect x="26" y="42" width="24" height="20" rx="3" fill="#0072B2"/><rect x="58" y="42" width="24" height="20" rx="3" fill="#0072B2"/><rect x="90" y="42" width="24" height="20" rx="3" fill="#0072B2"/><rect x="122" y="42" width="24" height="20" rx="3" fill="#0072B2"/>`
        + `<line x1="20" y1="110" x2="154" y2="110" stroke="#94a3b8" stroke-width="2"/>`
        + `<rect x="26" y="84" width="24" height="20" rx="3" fill="#D55E00"/><rect x="58" y="84" width="24" height="20" rx="3" fill="#D55E00"/><rect x="90" y="84" width="24" height="20" rx="3" fill="#D55E00"/><rect x="122" y="84" width="24" height="20" rx="3" fill="#D55E00"/>`
        + `<text x="87" y="130" text-anchor="middle" font-size="9.5" fill="#991b1b">Light and warmth differ by shelf</text>`
        + `<rect x="184" y="6" width="172" height="136" rx="8" fill="#f0fdf4" stroke="#86efac"/>`
        + `<text x="270" y="24" text-anchor="middle" font-size="11" font-weight="700" fill="#166534">Randomised across shelves</text>`
        + `<line x1="200" y1="68" x2="340" y2="68" stroke="#94a3b8" stroke-width="2"/>`
        + `<rect x="206" y="42" width="24" height="20" rx="3" fill="#0072B2"/><rect x="238" y="42" width="24" height="20" rx="3" fill="#D55E00"/><rect x="270" y="42" width="24" height="20" rx="3" fill="#D55E00"/><rect x="302" y="42" width="24" height="20" rx="3" fill="#0072B2"/>`
        + `<line x1="200" y1="110" x2="340" y2="110" stroke="#94a3b8" stroke-width="2"/>`
        + `<rect x="206" y="84" width="24" height="20" rx="3" fill="#D55E00"/><rect x="238" y="84" width="24" height="20" rx="3" fill="#0072B2"/><rect x="270" y="84" width="24" height="20" rx="3" fill="#0072B2"/><rect x="302" y="84" width="24" height="20" rx="3" fill="#D55E00"/>`
        + `<text x="270" y="130" text-anchor="middle" font-size="9.5" fill="#166534">Both groups share every shelf</text>`
        + `</svg>`;
    }
    if (kind === 'blinding') {
      return svgStart(360, 124, 'How coded blinding and the Tally Key file work')
        + `<rect x="6" y="14" width="94" height="72" rx="7" fill="#eff6ff" stroke="#93c5fd"/>`
        + `<text x="53" y="34" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1e40af">1. Label with</text>`
        + `<text x="53" y="49" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1e40af">codes</text>`
        + `<text x="53" y="70" text-anchor="middle" font-size="9.5" fill="#334155">Group A / Group B</text>`
        + `<path d="M104 50h20m-5-5l5 5-5 5" fill="none" stroke="#64748b" stroke-width="1.8" stroke-linecap="round"/>`
        + `<rect x="130" y="14" width="100" height="72" rx="7" fill="#f8fafc" stroke="#cbd5e1"/>`
        + `<text x="180" y="34" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f172a">2. Measure &amp;</text>`
        + `<text x="180" y="49" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f172a">analyse blind</text>`
        + `<text x="180" y="70" text-anchor="middle" font-size="9.5" fill="#475569">Enter A / B in Tally</text>`
        + `<path d="M234 50h20m-5-5l5 5-5 5" fill="none" stroke="#64748b" stroke-width="1.8" stroke-linecap="round"/>`
        + `<rect x="260" y="14" width="94" height="72" rx="7" fill="#f0fdf4" stroke="#86efac"/>`
        + `<text x="307" y="34" text-anchor="middle" font-size="10.5" font-weight="700" fill="#166534">3. Open Key</text>`
        + `<text x="307" y="49" text-anchor="middle" font-size="10.5" font-weight="700" fill="#166534">at the end</text>`
        + `<text x="307" y="70" text-anchor="middle" font-size="9.5" fill="#14532d">key.json reveals</text>`
        + `<text x="180" y="109" text-anchor="middle" font-size="9.5" fill="#475569">Plan generates the private Key file (key.json) to match A / B back to ${giv} vs ${ctrl}.</text>`
        + `</svg>`;
    }
    if (kind === 'sdsem') {
      return svgStart(360, 134, 'SD vs SEM: individual spread vs precision of the mean')
        + `<rect x="4" y="6" width="352" height="122" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>`
        + `<text x="18" y="26" font-size="10.5" font-weight="700" fill="#0f172a">SD (Standard Deviation): spread of individual ${subs}</text>`
        + `<line x1="36" y1="48" x2="324" y2="48" stroke="#cbd5e1" stroke-width="1.5"/>`
        + `<circle cx="88" cy="48" r="4.5" fill="#0072B2"/><circle cx="122" cy="48" r="4.5" fill="#0072B2"/><circle cx="154" cy="48" r="4.5" fill="#0072B2"/><circle cx="176" cy="48" r="4.5" fill="#0072B2"/><circle cx="204" cy="48" r="4.5" fill="#0072B2"/><circle cx="242" cy="48" r="4.5" fill="#0072B2"/><circle cx="272" cy="48" r="4.5" fill="#0072B2"/>`
        + `<line x1="112" y1="62" x2="248" y2="62" stroke="#0072B2" stroke-width="2.5"/><text x="180" y="75" text-anchor="middle" font-size="9.5" font-weight="600" fill="#0072B2">Wide bar = SD (what power needs)</text>`
        + `<text x="18" y="96" font-size="10.5" font-weight="700" fill="#9a3412">SEM (Standard Error = SD / sqrt(n)): much smaller</text>`
        + `<line x1="154" y1="108" x2="206" y2="108" stroke="#D55E00" stroke-width="3"/><circle cx="180" cy="108" r="4" fill="#D55E00"/>`
        + `<text x="180" y="122" text-anchor="middle" font-size="9.5" fill="#9a3412">If the paper prints SEM, Tally needs n to convert it back to SD.</text>`
        + `</svg>`;
    }
    if (kind === 'peek') {
      return svgStart(360, 118, 'False alarm risk rises with repeated peeking')
        + `<rect x="4" y="6" width="352" height="106" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>`
        + `<text x="18" y="26" font-size="10.5" font-weight="700" fill="#0f172a">Chance of a false alarm (when there is no real effect)</text>`
        + `<text x="18" y="54" font-size="10" fill="#334155">1 test at the end</text>`
        + `<rect x="135" y="42" width="52" height="16" rx="3" fill="#009E73"/><text x="195" y="54" font-size="10" font-weight="700" fill="#166534">5%</text>`
        + `<text x="18" y="84" font-size="10" fill="#334155">5 peeks &amp; stop early</text>`
        + `<rect x="135" y="72" width="146" height="16" rx="3" fill="#D55E00"/><text x="289" y="84" font-size="10" font-weight="700" fill="#9a3412">~14% (nearly 3x)</text>`
        + `<text x="18" y="103" font-size="9.5" fill="#475569">Checking welfare is always fine; just do not stop early because p &lt; 0.05.</text>`
        + `</svg>`;
    }
    if (kind === '3rs') {
      return svgStart(360, 118, 'The 3Rs: Replacement, Reduction, Refinement')
        + `<rect x="6" y="10" width="110" height="98" rx="8" fill="#eff6ff" stroke="#93c5fd"/>`
        + `<text x="61" y="32" text-anchor="middle" font-size="11" font-weight="700" fill="#1e40af">Replacement</text>`
        + `<text x="61" y="52" text-anchor="middle" font-size="9.5" fill="#334155">Can cells, tissues,</text>`
        + `<text x="61" y="66" text-anchor="middle" font-size="9.5" fill="#334155">or models answer</text>`
        + `<text x="61" y="80" text-anchor="middle" font-size="9.5" fill="#334155">the question?</text>`
        + `<rect x="125" y="10" width="110" height="98" rx="8" fill="#f0fdf4" stroke="#86efac"/>`
        + `<text x="180" y="32" text-anchor="middle" font-size="11" font-weight="700" fill="#166534">Reduction</text>`
        + `<text x="180" y="52" text-anchor="middle" font-size="9.5" fill="#334155">Use the right</text>`
        + `<text x="180" y="66" text-anchor="middle" font-size="9.5" fill="#334155">sample size so</text>`
        + `<text x="180" y="80" text-anchor="middle" font-size="9.5" fill="#334155">no ${sub} is wasted.</text>`
        + `<rect x="244" y="10" width="110" height="98" rx="8" fill="#fff7ed" stroke="#fdba74"/>`
        + `<text x="299" y="32" text-anchor="middle" font-size="11" font-weight="700" fill="#9a3412">Refinement</text>`
        + `<text x="299" y="52" text-anchor="middle" font-size="9.5" fill="#334155">Minimise pain,</text>`
        + `<text x="299" y="66" text-anchor="middle" font-size="9.5" fill="#334155">stress, and set</text>`
        + `<text x="299" y="80" text-anchor="middle" font-size="9.5" fill="#334155">humane stops.</text>`
        + `</svg>`;
    }
    if (kind === 'power') {
      return svgStart(360, 114, 'Understanding 8 in 10 statistical power')
        + `<rect x="4" y="6" width="352" height="102" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>`
        + `<text x="18" y="25" font-size="10.5" font-weight="700" fill="#0f172a">What "8 times in 10" (80% power) means</text>`
        + Array.from({ length: 10 }, (_, i) => `<rect x="${18 + i * 32}" y="38" width="24" height="22" rx="4" fill="${i < 8 ? '#0072B2' : '#e2e8f0'}"/><text x="${30 + i * 32}" y="53" text-anchor="middle" font-size="9.5" font-weight="700" fill="${i < 8 ? '#ffffff' : '#64748b'}">${i < 8 ? '\u2713' : '-'}</text>`).join('')
        + `<text x="18" y="79" font-size="9.5" fill="#334155">If your target change is real, repeating this study 10 times detects it 8 times.</text>`
        + `<text x="18" y="96" font-size="9.5" fill="#475569">Below 8 in 10 risks missing a real effect and wasting ${subs} and effort.</text>`
        + `</svg>`;
    }
    if (kind === 'ancova') {
      return svgStart(360, 134, 'How baseline adjustment (ANCOVA) removes background noise')
        + `<rect x="4" y="6" width="166" height="122" rx="8" fill="#fef2f2" stroke="#fca5a5"/>`
        + `<text x="87" y="24" text-anchor="middle" font-size="10.5" font-weight="700" fill="#991b1b">End values alone (noisy)</text>`
        + `<line x1="22" y1="96" x2="152" y2="96" stroke="#94a3b8" stroke-width="1.2"/>`
        + `<circle cx="52" cy="48" r="4.5" fill="#0072B2"/><circle cx="62" cy="68" r="4.5" fill="#0072B2"/><circle cx="48" cy="84" r="4.5" fill="#0072B2"/>`
        + `<circle cx="112" cy="40" r="4.5" fill="#D55E00"/><circle cx="122" cy="60" r="4.5" fill="#D55E00"/><circle cx="108" cy="78" r="4.5" fill="#D55E00"/>`
        + `<text x="87" y="116" text-anchor="middle" font-size="9" fill="#991b1b">Starting differences blur the gap</text>`
        + `<rect x="184" y="6" width="172" height="122" rx="8" fill="#f0fdf4" stroke="#86efac"/>`
        + `<text x="270" y="24" text-anchor="middle" font-size="10.5" font-weight="700" fill="#166534">Adjusted for baseline (ANCOVA)</text>`
        + `<line x1="202" y1="96" x2="342" y2="96" stroke="#94a3b8" stroke-width="1.2"/>`
        + `<line x1="208" y1="88" x2="336" y2="42" stroke="#0072B2" stroke-width="2"/>`
        + `<line x1="208" y1="74" x2="336" y2="28" stroke="#D55E00" stroke-width="2"/>`
        + `<circle cx="228" cy="81" r="3.8" fill="#0072B2"/><circle cx="272" cy="65" r="3.8" fill="#0072B2"/><circle cx="316" cy="49" r="3.8" fill="#0072B2"/>`
        + `<circle cx="228" cy="67" r="3.8" fill="#D55E00"/><circle cx="272" cy="51" r="3.8" fill="#D55E00"/><circle cx="316" cy="35" r="3.8" fill="#D55E00"/>`
        + `<text x="270" y="116" text-anchor="middle" font-size="9" fill="#166534">Same data, clearer treatment effect</text>`
        + `</svg>`;
    }
    if (kind === 'fieldpatch') {
      return svgStart(360, 114, 'How a Field Patch tailors your questions without changing the statistics')
        + `<rect x="6" y="14" width="100" height="68" rx="7" fill="#eff6ff" stroke="#93c5fd"/>`
        + `<text x="56" y="38" text-anchor="middle" font-size="10" font-weight="700" fill="#1e40af">1. Pick species</text>`
        + `<text x="56" y="54" text-anchor="middle" font-size="9.5" fill="#334155">or build a patch</text>`
        + `<path d="M110 48h18m-5-5l5 5-5 5" fill="none" stroke="#64748b" stroke-width="1.8" stroke-linecap="round"/>`
        + `<rect x="132" y="14" width="102" height="68" rx="7" fill="#f8fafc" stroke="#cbd5e1"/>`
        + `<text x="183" y="38" text-anchor="middle" font-size="10" font-weight="700" fill="#0f172a">2. Tailored words</text>`
        + `<text x="183" y="54" text-anchor="middle" font-size="9.5" fill="#475569">cages, g, weeks</text>`
        + `<path d="M238 48h18m-5-5l5 5-5 5" fill="none" stroke="#64748b" stroke-width="1.8" stroke-linecap="round"/>`
        + `<rect x="260" y="14" width="94" height="68" rx="7" fill="#f0fdf4" stroke="#86efac"/>`
        + `<text x="307" y="38" text-anchor="middle" font-size="10" font-weight="700" fill="#166534">3. Ready sheet</text>`
        + `<text x="307" y="54" text-anchor="middle" font-size="9.5" fill="#14532d">exact columns</text>`
        + `<text x="180" y="102" text-anchor="middle" font-size="9.2" fill="#475569">Only vocabulary and housing rules change; the statistical engine stays identical.</text>`
        + `</svg>`;
    }
    return '';
  }

  function buildGuideContent(qid, st) {
    const ab = TP() && TP().about ? TP().about() : {};
    const pkId = (st && st.pack) || (ab && ab.pack && ab.pack.id) || '';
    const fullPk = (root.TRIAL_PACKS && pkId && root.TRIAL_PACKS[pkId]) || (root.TallyField && pkId && typeof root.TallyField.pack === 'function' ? root.TallyField.pack(pkId) : null) || {};
    const W = (ab && ab.pack && ab.pack.words) || fullPk.words || {};
    const F = fullPk.features || {};
    const ans = (st && st.answers) || {};
    const sub = W.subject || 'subject', subs = W.subjects || 'subjects';
    const h1 = W.holder || 'container', hs = W.holders || 'containers';
    const meas = (ab.main && ab.main.label) ? ab.main.label.toLowerCase() : 'your outcome';
    const unit = (ab.main && ab.main.unit) ? ab.main.unit : '';
    const given = (typeof ans.o_given === 'string' && ans.o_given.trim() && ans.o_given !== 'what is given') ? ans.o_given.trim() : 'the treatment';
    const ctx = {
      subject: sub, subjects: subs, holder: h1, holders: hs,
      givenShort: given.slice(0, 18), ctrlShort: 'Control',
    };
    const socialNote = F.social
      ? ` Because ${subs} are social animals, welfare guidelines (3Rs: Refinement) normally require group housing (typically in same-sex groups under local institutional rules) and discourage solo housing unless scientifically or ethically justified. Statistically, using more independent ${hs} (while following local welfare rules on group size and sex) gives higher power than crowding more ${subs} into fewer ${hs}.`
      : '';
    const isAnimal = !!(F.endpoint || ['mice', 'flies', 'silkworms'].includes(pkId));
    const isHuman = !!(F.consent || ['medicine', 'psychology', 'education', 'sports'].includes(pkId));
    const measPair = (() => {
      const ms = Array.isArray(fullPk.measures) ? fullPk.measures.slice(0, 2) : [];
      return ms.length >= 2 ? ms.map(m => m.unit ? `${m.label} (${m.unit})` : m.label).join(' and ') : 'your main outcome and a secondary outcome';
    })();
    const formPair = (() => {
      const fs = Array.isArray(fullPk.given_forms) ? fullPk.given_forms.slice(0, 2) : [];
      return fs.length >= 2 ? fs.map(f => f.label).join('; or ') : 'adding a treatment, changing a condition, or comparing two approaches';
    })();
    const hasBaseAlready = !!(ans.o_when && ['startend', 'daily', 'weekly', 'logged', 'set', 'beforeafter'].includes(ans.o_when.id)) || (ans.o_cross && ans.o_cross.id === 'before');
    const srcHint = (() => {
      if (isAnimal) return `Supplier ${subs} often arrive in distinct shipments (deliveries), while bred ${subs} come in ${W.origins || 'litters'}.`;
      if (isHuman) return `Participants recruited from multiple clinics, schools, or sites may differ slightly by site.`;
      if (pkId === 'cells') return `Cells bought from a cell bank vs maintained in-house vs primary donor cells differ in passage history and donor variability.`;
      return `Recording whether ${subs} come from one batch, multiple suppliers, or several sites helps catch hidden batch effects.`;
    })();
    const map = {
      g_data: {
        topic: 'Getting started',
        ask: 'Choose whether you are planning this experiment ahead of time, or analysing results you already collected.',
        example: 'Planning ahead lets you calculate sample size, generate blinded randomisation lists, and date-stamp your Plan before collecting data.',
        why: 'Separating planned studies from already-collected data keeps your Methods honest and lets journals and funders verify that your test was chosen before seeing the results.',
      },
      n_kind: {
        topic: 'Your research field',
        ask: 'Pick the broad category closest to what you study so the next screen shows the right species or discipline choices.',
        example: 'Picking Animals opens mice, fruit flies, silkworms, and custom species setups; picking Things or materials opens chemistry, physics, and engineering.',
        why: 'Each Field Patch adapts the wording, common measures, default units, and housing rules to your field while keeping the exact same statistical rigour.',
        diagram: 'fieldpatch',
      },
      pack: {
        topic: 'Species & field wording',
        ask: 'Choose your species or field so every question uses familiar terms (like cages, grams, and weeks) instead of generic placeholders.',
        example: 'Not listed yet? Pick "Another animal (use general wording)" to start immediately with plain words, or "+ Create a custom Field Patch" to define your own species vocabulary (housing, life stages, typical measures) and reuse or share it.',
        why: 'A Field Patch is simply a reusable word list for your discipline. It builds matching Datasheet columns and applies field-specific rules (such as social housing or humane endpoints for live animals) without changing the statistics.',
        diagram: 'fieldpatch',
      },
      o_live: {
        topic: '3Rs: Replacement',
        ask: `Before starting a live ${sub} study, confirm whether living ${subs} are genuinely needed to answer your question, or whether cell lines, tissues, or computer models could work instead.`,
        example: `For example: measuring whole-body metabolism, appetite, or behaviour requires a living ${sub}, whereas testing basic cell toxicity can often be done in culture.`,
        why: 'This is the Replacement step of the 3Rs (Replacement, Reduction, Refinement). Ethics committees, funders, and ARRIVE 2.0 reporting guidelines ask why live animals were required.',
        diagram: '3rs',
      },
      o_sex: {
        topic: 'Sex as a biological variable',
        ask: `Choose whether your study includes females only, males only, or both sexes of ${subs}.`,
        example: 'Including both sexes is recommended by most funders unless your scientific question applies to one sex only (such as pregnancy or prostate biology).',
        why: 'When both sexes are included, females and males are balanced evenly across treatment groups and sex differences are accounted for in the analysis.',
      },
      o_line: {
        topic: 'Strain, line & genetic background',
        ask: `Pick the strain, breed, or genetic line of ${subs} you will use. You can tick more than one if comparing strains or using a mutant alongside its wild-type background.`,
        example: 'If you pick "A genetically modified line", enter both the wild-type background strain (e.g. C57BL/6J or CD-1) and the mutant line name (e.g. Apoe-/-) so both groups are clearly identified.',
        why: 'Genetic background strongly affects baseline physiology and drug or diet responses. Recording both wild-type and mutant names keeps your Methods reproducible.',
      },
      o_source: {
        topic: 'Origin & baseline variation',
        ask: `Choose where your ${subs} come from (for example one supplier, multiple deliveries, or bred in-house).`,
        example: srcHint,
        why: `Where ${subs} come from determines whether treatments should be balanced across deliveries, batches, or sites so hidden batch effects do not masquerade as treatment effects.`,
      },
      o_measures: {
        topic: 'Outcomes & units',
        ask: isAnimal
          ? `Tick every measurement or sample you plan to log from each ${sub}, including any organs or tissues dissected at the end. Check or edit units right inside each selected row.`
          : `Tick every measurement you plan to log from each ${sub}. Once ticked, check or change the measurement unit right inside that row.`,
        example: `For example: tick ${measPair}. For general outcomes like Concentration, Gene expression, or Dissected tissue, type what you are measuring right beside the unit.`,
        why: 'Your chosen outcomes and units build your Datasheet columns automatically and ensure power calculations speak in your exact units.',
      },
      o_differs: {
        topic: 'Treatment vs observation',
        ask: `Are you deliberately changing something for some ${subs} and comparing them with others?`,
        example: 'Pick Yes for planned interventions or treatments. Pick No if you are comparing natural groups (such as Female vs Male or two existing sites) or checking a correlation.',
        why: 'This splits planned intervention experiments (which need randomisation, controls, and blinding) from observational comparisons.',
      },
      o_form: {
        topic: 'How treatment is delivered',
        ask: `Pick how ${subs} will receive the change. Click the (i) icon next to any option on the left to see a concrete example right here.`,
        example: `Options in this field include: ${formPair}. Click any (i) button on the left for specific control and setup guidance.`,
        why: `How the change is applied determines two big things: what control comparator makes a fair test, and whether ${subs} in one ${h1} share one treated source (pseudoreplication).`,
      },
      o_given: {
        topic: 'Naming the treatment',
        ask: 'Type a short, clear name for the thing that changes across groups (the substance, setting, or intervention itself).',
        example: isAnimal
          ? 'Type "protein", "sugar", or "Compound X". Leave out doses like "5%" or group labels like "High" here; you can enter quantities next.'
          : isHuman
            ? 'Type the intervention name (such as "spaced practice", "caffeine", or "cognitive load"). You can enter levels or variants next.'
            : 'Type a short name for the factor you are changing (such as "catalyst A", "ethanol", "biochar", or "voltage"). Leave out specific values for now.',
        why: 'This exact name carries through every later question, your layout diagram, your Datasheet headers, and your Methods text.',
      },
      o_usual: {
        topic: 'Choosing a fair control',
        ask: ['temperature', 'oxygen level', 'light cycle', 'pH', 'humidity'].includes(given)
          ? `Choose the standard baseline ${given} that your test ${subs} will be compared against.`
          : `Choose what the comparison (control) ${subs} get so the only real difference between groups is ${given}.`,
        example: ['temperature', 'oxygen level', 'light cycle', 'pH', 'humidity'].includes(given)
          ? `For example: standard incubator settings (37 \u00b0C, 21% O2, dark) vs heat shock (42 \u00b0C) or hypoxia (1% O2), or room temperature (20 \u00b0C) vs heated reactions.`
          : pkId === 'cells'
            ? `For drug treatments in culture, control wells usually receive the exact same solvent (such as 0.1% DMSO) without ${given}.`
            : isAnimal
              ? `For a diet study, controls usually eat the exact same base diet without ${given}. For an injection or live-microbe study, controls receive sterile saline or the carrier alone.`
              : isHuman
                ? `In human or classroom studies, controls receive usual practice, standard materials, a neutral prompt, or a taste-matched placebo without ${given}.`
                : `Comparison ${subs} should experience the exact same baseline conditions, carrier, or standard procedure without ${given}.`,
        why: 'If controls do not match the baseline conditions, carrier, or handling, you cannot tell whether changes came from the test factor or from background differences.',
      },
      o_amounts: {
        topic: 'Number of treatment levels',
        ask: `Will you test one single level of ${given} against the control, or compare multiple doses or levels?`,
        example: `Pick "One quantity" for a two-group study (e.g. 5% ${given} vs Control). Pick "More than one" for dose-response studies (e.g. Control, Low, Medium, High).`,
        why: 'Two groups use a two-group comparison (like Welch t-test or ANCOVA); three or more levels use multi-group tests with proper multiple-comparison control.',
      },
      o_when: {
        topic: 'Baseline & repeated readings',
        ask: `Choose how often you will record ${meas} during the study.`,
        example: `For growth or weight studies over weeks, measuring "At the start and the end" (or every week) gives you each ${sub}'s starting baseline.`,
        why: `Having a starting baseline lets the analysis adjust for each ${sub}'s starting ${meas} (ANCOVA), which removes background variation and substantially improves statistical power.`,
        diagram: 'ancova',
      },
      q_allow: {
        topic: 'Baseline adjustment (ANCOVA & blocking)',
        ask: hasBaseAlready
          ? `Starting ${meas} is already included automatically. Tick Age, ${W.origin || 'litter'}, or type another baseline trait ONLY if you will record it for every ${sub} before treatment starts.`
          : `Pick any starting measurement (recorded before treatment begins) that strongly affects ${meas}, so the analysis can adjust for it.`,
        example: hasBaseAlready
          ? `How each item enters the model: a continuous number (like starting ${meas} or initial blood glucose) becomes a straight-line covariate in ANCOVA; a grouping factor (like ${W.origin || 'litter'}) becomes a blocking column. If all ${subs} are already the same age, Age needs no extra term.`
          : `For example: ticking starting ${meas} or typing another baseline number (like initial blood glucose) adds a covariate column for ANCOVA; ticking ${W.origin || 'litter'} adds a blocking column.`,
        why: `Adjusting for a strong starting trait subtracts out natural ${sub}-to-${sub} variation before comparing groups, making real treatment effects easier to detect without needing extra ${subs}.`,
        diagram: 'ancova',
      },
      q_sex: {
        topic: 'Sex differences & power',
        ask: 'Decide whether you want to account for sex alongside your main question, or formally test whether females and males react differently.',
        example: 'Most studies pick "Account for sex alongside the main test": sex is included in the analysis and female and male summaries are reported separately with no extra subjects needed.',
        why: 'Formally proving a sex interaction tests a "difference of two differences", which requires about 4 times as many subjects. If sex difference is your main scientific aim, it is much cleaner to design a dedicated study focused directly on that question.',
      },
      q_purpose: {
        topic: 'Study goal',
        ask: 'Confirm what you want your statistical test to show about the groups.',
        example: 'Nearly all lab studies pick "Whether the groups differ". Only pick equivalence or non-inferiority if you must prove a treatment matches or is no worse than a standard within a pre-set margin.',
        why: 'Difference tests and equivalence tests run opposite statistical hypotheses and require different sample sizes.',
      },
      o_together: {
        topic: 'Housing & experimental unit',
        ask: `Choose whether some ${subs} will share a ${h1} together, or whether every ${sub} will be housed alone. If they live together, confirm right below whether they share ${given} (for example, one food hopper or water bottle per ${h1}).`,
        example: `When ${subs} share one ${h1} and eat or drink from the same treated source, every ${sub} in that ${h1} shares exposure, so the ${h1} is the independent experimental unit.`,
        why: `Counting individual ${subs} as independent when they share a ${h1} and treatment is pseudoreplication, which creates false alarms.${socialNote}`,
        diagram: 'pseudo',
      },
      o_per_holder: {
        topic: 'Pseudoreplication',
        ask: `Enter how many ${subs} are kept in each ${h1}.`,
        example: `For example: 3 ${subs} per ${h1} means 36 ${subs} fill 12 ${hs} (6 ${hs} per group).`,
        why: `${subs.charAt(0).toUpperCase() + subs.slice(1)} sharing a ${h1} share local environment and treatment exposure, so they are NOT independent. When a ${h1} shares ${given}, the ${h1} is the experimental unit and ${meas} is averaged across all ${subs} inside each ${h1} so your p-value stays honest.${socialNote}`,
        diagram: 'pseudo',
      },
      o_reach: {
        topic: 'Pseudoreplication (experimental unit)',
        ask: `Does every ${sub} in a ${h1} get its own separate measured portion of ${given}, or do they share one source inside the ${h1}?`,
        example: isAnimal
          ? `Shared food or water inside a ${h1} affects every ${sub} together. Oral gavage or individual injections give each ${sub} its own portion.`
          : `Treating an entire ${h1} at once (such as one plate, pot, batch, or classroom) makes the ${h1} shared; treating each ${sub} individually keeps each ${sub} independent.`,
        why: `If ${subs} in one ${h1} share ${given}, the ${h1} (not the individual ${sub}) is the independent experimental unit. Treating individual ${subs} as independent when they share a ${h1} is pseudoreplication and creates high false-alarm rates.${socialNote}`,
        diagram: 'pseudo',
      },
      s_groupmeas: {
        topic: 'Measurement level',
        ask: `Do you record one ${meas} number for each individual ${sub}, or one combined number for the whole ${h1}?`,
        example: isAnimal
          ? `For example: body weight is measured per ${sub}; total food eaten from a shared source is measured per whole ${h1}.`
          : `For example: measuring each individual ${sub} gives per-${sub} rows; measuring one pooled reading per ${h1} gives one value per ${h1}.`,
        why: `If you record one number per ${h1}, the number of ${hs} is your sample size directly.`,
        diagram: 'pseudo',
      },
      o_who: {
        topic: 'Avoiding observer bias',
        ask: `Choose whether one person will measure all ${subs}, or whether several people will share the work.`,
        example: `If two people help record ${meas}, make sure BOTH people measure equal numbers of treated and control ${hs} (blinded), rather than Person A measuring one group and Person B measuring the other.`,
        why: `Different people handle ${subs} and read instruments slightly differently. If Person A measures only one group and Person B measures the other, you cannot separate a treatment effect from a person effect.`,
        bestPractice: 'Best practice: If more than one person takes measurements, split every group evenly between observers and keep everyone blinded to treatment codes.',
        diagram: 'observer',
      },
      s_interim: {
        topic: 'Avoiding false alarms (peeking)',
        ask: `Will you run statistical comparisons between groups before the study finishes and potentially stop early if it looks significant?`,
        example: isAnimal
          ? `Checking ${subs} daily for health and welfare is always fine and encouraged. This question is only about running statistical tests early to decide whether to stop or add more ${subs}.`
          : `Checking equipment and data quality as you go is always fine. This question is only about running statistical tests early to decide whether to stop or add more ${subs}.`,
        why: 'Testing repeatedly at p < 0.05 and stopping as soon as you see a "significant" p-value inflates false alarms from 5% to around 14% after 5 peeks, unless strict stopping thresholds are planned up front.',
        diagram: 'peek',
      },
      o_earlier: {
        topic: 'Data for sample-size & power',
        ask: `Do you have earlier ${meas} measurements for similar ${subs} (from a previous run in your lab or from a published paper)?`,
        example: `Look in a published results table or figure caption for the control group mean and \u00b1 value (SD or SEM), plus how many ${subs} were in that group.`,
        why: `To calculate how many ${subs} you need (power analysis), the calculation needs to know how much individual ${subs} naturally vary from each other.`,
        diagram: 'sdsem',
      },
      s_e_mean: {
        topic: 'Earlier control average',
        ask: `Type the typical average ${meas}${unit ? ' (in ' + unit + ')' : ''} reported for the control or baseline group in those earlier results.`,
        example: `For example: if an earlier study reported control ${subs} averaged 15.6 \u00b1 0.6${unit ? ' ' + unit : ''}, type 15.6 here.`,
        why: 'Knowing the baseline average converts percentage targets (like "a 10% or 20% change") into exact physical units for your power calculation.',
        diagram: 'sdsem',
      },
      s_e_pm: {
        topic: 'Earlier reported error (\u00b1 value)',
        ask: `Type the number written after the \u00b1 symbol beside the average in that paper or summary.`,
        example: `For example: if a table says 15.6 \u00b1 0.6${unit ? ' ' + unit : ''}, type 0.6 here. The next step asks whether that 0.6 was SD or SEM.`,
        why: `The \u00b1 value measures how tightly or widely individual ${subs} cluster around the average, which directly determines how many ${subs} are needed to detect a change.`,
        diagram: 'sdsem',
      },
      s_e_pmkind: {
        topic: 'SD vs SEM',
        ask: 'Check the paper table footnote or figure legend to see whether the \u00b1 number is Standard Deviation (SD) or Standard Error of the Mean (SEM / SE).',
        example: 'Look for text like "Values are mean \u00b1 SD" or "mean \u00b1 SEM". SEM is always smaller than SD by a factor of sqrt(n).',
        why: `Power calculations MUST use SD (the real spread between ${subs}), never raw SEM. When a paper reports SEM, it is converted back to SD using the paper sample size on the next step. If unmarked, a safe conservative estimate is used.`,
        diagram: 'sdsem',
      },
      s_e_n: {
        topic: 'How reliable is the paper n?',
        ask: `Type how many independent ${subs} were in that control group in the earlier paper or pilot.`,
        example: `A published group of n = 6 is common, but a spread estimated from only 6 ${subs} can easily be smaller than your real study spread. A paper with n >= 12 to 20 per group gives a steadier estimate.`,
        why: 'Because small studies (like n = 6) often underestimate true variation, a tiny paper SD is NOT taken at face value: a statistical safety margin is applied automatically (the upper 80% confidence limit of the SD, Browne 1995, and at least 1.5x for published papers, Vickers 2003).',
        diagram: 'sdsem',
      },
      o_about: {
        topic: 'Your planned study size',
        ask: `Now switch from the earlier paper to YOUR OWN study: enter how many ${subs} you plan to include.`,
        example: F.sexes
          ? `For both sexes, enter females and males separately (e.g. 18 female and 18 male = 36 in all). Not sure yet? Tap "Not sure how many" and use "Save & ask advisor" below.`
          : `Enter the total number of ${subs} across all groups. Not sure yet? Tap "Not sure how many" and use "Save & ask advisor" below.`,
        why: `Your total count and housing setup generate your study diagram and exact statistical power calculation on the next screen.`,
        diagram: 'power',
      },
      r_smallest: {
        topic: 'Choosing a meaningful target change',
        ask: `What is the smallest change in ${meas} that would actually matter scientifically or practically in your field?`,
        example: 'How researchers choose this: (1) a published threshold in your field, (2) a practical shift such as 10% to 20% of the control average, or (3) the effect seen in a pilot study. Not sure? Ask your supervisor or click "Save & ask advisor" below.',
        why: `Statistical power depends on what size change you refuse to miss. Detecting a tiny 2% shift needs far more ${subs} than detecting a clear 15% shift, so choosing this number is a scientific decision first, not just maths.`,
        diagram: 'power',
      },
      s_picture: {
        topic: 'Interactive power explorer',
        ask: 'Review your planned layout on the left and edit any number here (cages per group, subjects per cage, target change, or expected loss) to find the fewest subjects needed for 80% or 90% power.',
        example: '80% statistical power (finding a real effect 8 times in 10) is the standard minimum in most research. 90% power (9 times in 10) gives a stronger safety margin against missing a real effect.',
        why: 'When earlier numbers come from a published paper (even a small n = 6), a conservative SD safety margin is applied (Browne 1995 upper 80% CI and Vickers 2003 1.5x paper floor) so you are less likely to run an underpowered study.',
        diagram: 'power',
      },
      s_morder: {
        topic: 'Randomisation (measuring order)',
        ask: `Before you start taking ${meas} readings, would you like a randomised measuring order table generated for you?`,
        example: `Instead of measuring all treated ${subs} at 9 AM and all controls at 2 PM, a balanced random order alternates groups steadily through the session.`,
        why: 'Instrument drift, observer fatigue, and time-of-day shifts happen during every measuring session. Randomising the measuring order stops timing effects from masking or mimicking a treatment effect.',
        bestPractice: 'Best practice: Always randomise your measuring order before starting so time-of-day drift or fatigue never skews one group over another.',
        diagram: 'random',
      },
      r_pick: {
        topic: 'Randomisation (group assignment)',
        ask: `Would you like ${hs} or ${subs} randomly assigned to ${given} (and spread fairly across shelves, racks, or batches)?`,
        example: 'A ready-to-print allocation table and layout map will be generated on your Plan page before you start.',
        why: `Human selection is subtly biased (we unconsciously grab calmer, larger, or easier-to-reach ${subs} first, or cluster one group in one spot). True randomisation balances both known and unknown differences across groups.`,
        bestPractice: 'Best practice: Always include formal randomisation for group assignment and physical placement. Asking a lab mate or classmate to help takes minutes and protects your results from hidden bias.',
        diagram: 'random',
      },
      r_conceal: {
        topic: 'Blinding (allocation concealment)',
        ask: `While setting up the ${hs} and assigning ${subs} at the start, will the person placing them know in advance which group is next on the list?`,
        example: `Label ${hs} with neutral IDs first, then assign treatments from your random allocation list so nobody can consciously or unconsciously match a specific ${sub} to a specific group.`,
        why: `Even well-meaning researchers introduce selection bias if they know which group comes next while placing ${subs}.`,
        bestPractice: 'Best practice: Conceal treatment allocation during setup so every subject has an equal, unbiased chance of entering any group.',
        diagram: 'blinding',
      },
      r_codes: {
        topic: 'Blinding (during measurement)',
        ask: `When measuring ${meas}, will the people recording the numbers be kept blind to which group received ${given} (seeing only codes like Group A and Group B)?`,
        example: `One colleague or classmate labels samples, diets, or ${hs} with neutral codes (Group A / Group B) using the generated code sheet, while the person taking measurements sees only the code.`,
        why: 'Studies without blinded measurement consistently report inflated treatment effects because human expectations subtly influence readings and judgements.',
        bestPractice: 'Best practice: Keep everyone measuring or scoring outcomes fully blinded to treatment groups until every reading has been recorded.',
        diagram: 'blinding',
      },
      r_carers: {
        topic: 'Blinding (daily care)',
        ask: `Will the technicians or staff caring for the ${subs} know which ones are getting ${given}?`,
        example: `If diets, bottles, or ${hs} look identical and carry only coded tags (e.g. Group A / Group B), daily care staff stay blinded too.`,
        why: `Keeping care staff blinded prevents subtle unintentional differences in handling, checking, or ${h1} placement between groups.`,
        bestPractice: 'Best practice: Keep daily carers blinded using coded labels whenever feasible so every group receives identical care and handling.',
        diagram: 'blinding',
      },
      r_analyst: {
        topic: 'Blinding (whole experiment & analysis)',
        ask: isAnimal
          ? `For animal studies, you must enter data regularly (such as daily body weight) to monitor animal welfare and spot humane endpoints immediately. Will you enter and analyse all data under coded group names (Group A / Group B) and only reveal the real groups after the analysis finishes?`
          : `Will you keep group names coded (like Group A and Group B) for the whole experiment, including while entering and analysing your data, and only reveal the real groups after the analysis finishes?`,
        example: `How unblinding works: on the Plan page, Allocation creates coded labels and saves a private Key file (key.json) on your computer. Enter your readings and run your planned analysis using the codes (Group A / Group B), then open key.json at the very end to match the codes back to your real group names.`,
        why: 'Staying blinded while entering data, checking outliers, and running the planned statistical test prevents unconscious cherry-picking and strengthens the credibility of your results.',
        bestPractice: 'Best practice: Remain fully blinded to which group is which throughout the entire experiment, including during data analysis. Ask a colleague or classmate to hold the Key file (key.json) until after your final analysis is completed.',
        diagram: 'blinding',
      },
      r_leave: {
        topic: '3Rs: Refinement & humane endpoints',
        ask: `Tick every early stopping rule (humane endpoint) from your animal licence that requires taking a ${sub} out of the study early.`,
        example: 'You can tick multiple rules (for example: 20% weight loss AND "My licence sets it: I need to check"). Click Next when done.',
        why: 'Writing down exact humane endpoints before the study starts protects animal welfare (3Rs: Refinement) and prevents ad-hoc exclusions later.',
        diagram: '3rs',
      },
      r_other_excl: {
        topic: 'Pre-planned exclusion rules',
        ask: `Besides humane endpoints, tick any genuine technical or health problem that could force a ${sub} or reading to be excluded.`,
        example: 'For example: an animal falling ill for an unrelated reason, or an instrument malfunction. Only tick rules you genuinely agree on before seeing results.',
        why: 'Agreeing exclusion rules up front protects your study from bias and makes your Methods completely transparent.',
      },
    };
    const hit = map[qid];
    if (hit) return Object.assign({}, hit, { ctx });
    const qObj = (root.TRIAL_QUESTIONS && root.TRIAL_QUESTIONS.screens || []).find(s => s.id === qid);
    const fallbackText = TP() && TP().fill && qObj ? TP().fill(qObj.info || qObj.why || '') : '';
    const iboxP = mainCol.querySelector('#main #ibox p');
    const txt = (iboxP && iboxP.textContent) || fallbackText || tr('Answer using what you know today. If you need to check a detail with your supervisor, pick "Not sure" or click "Save & ask advisor" below.');
    return {
      topic: GUIDE_SUB[qid] || tr('Study guide'),
      ask: txt,
      example: tr('Every answer is saved automatically and can be edited anytime on your Plan page.'),
      why: tr('Your answers select a valid statistical test, build your Datasheet columns, and draft transparent Methods text.'),
      ctx,
    };
  }

  function buildPowerExplorerNode(pe, mk) {
    let curK = Math.max(2, pe.kNow);
    let curPer = pe.per || 1;
    let curVal = pe.smVal;
    let curDrop = pe.dropPctNow || 0;
    const fmt = x => Number(Number(x).toPrecision(3));
    const wrap = mk('div', 'pe-wrap');
    const svgBox = mk('div', 'pe-svg');
    const readout = mk('div', 'pe-readout');
    const controls = mk('div', 'pe-ctrls');
    const optBox = mk('div', 'pe-optbox');
    const quickRow = mk('div', 'pe-quick');
    const applyRow = mk('div', 'pe-apply-row');
    const applyBtn = mk('button', 'btn primary pe-apply', tr('Apply to my study'));
    applyBtn.type = 'button';
    const applyMsg = mk('span', 'pe-msg', '');
    applyRow.append(applyBtn, applyMsg);

    const cap1 = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
    const mkNumIn = (min, max, step, val, aria) => {
      const n = doc.createElement('input');
      n.type = 'number'; n.className = 'in pe-num'; n.min = String(min); n.max = String(max); n.step = String(step);
      n.value = String(val); n.setAttribute('aria-label', aria);
      return n;
    };

    /* 1. Units (cages or subjects) per group: synced number box + slider */
    const kRow = mk('div', 'pe-row');
    const kLblText = `${cap1(pe.unitWord)} ${pe.cross ? 'in total' : 'per group'}`;
    const kLbl = mk('span', 'pe-lbl', kLblText);
    const kNum = mkNumIn(2, 500, 1, curK, kLblText);
    const kValEl = mk('strong', 'pe-val', '');
    const kRange = doc.createElement('input');
    kRange.type = 'range'; kRange.className = 'pe-slider'; kRange.min = '2';
    kRange.setAttribute('aria-label', kLblText);
    const kTop = mk('div', 'pe-row-top');
    kTop.append(kLbl, kNum, kValEl);
    kRow.append(kTop, kRange);
    controls.append(kRow);

    /* 2. Subjects per container (editable whenever shared housing is active!) */
    let perNum = null, perRange = null, perHint = null;
    if (pe.unitsShared && !pe.cross) {
      const pRow = mk('div', 'pe-row');
      const pLblText = `${cap1(pe.subjWord)} per ${pe.holderOne || 'container'}`;
      const pLbl = mk('span', 'pe-lbl', pLblText);
      perNum = mkNumIn(pe.minPer || 1, 12, 1, curPer, pLblText);
      perHint = mk('span', 'pe-hint', pe.social ? tr('min 2 (social)') : '');
      perRange = doc.createElement('input');
      perRange.type = 'range'; perRange.className = 'pe-slider';
      perRange.min = String(pe.minPer || 1); perRange.max = '10'; perRange.step = '1'; perRange.value = String(curPer);
      perRange.setAttribute('aria-label', pLblText);
      const pTop = mk('div', 'pe-row-top');
      pTop.append(pLbl, perNum, perHint);
      pRow.append(pTop, perRange);
      controls.append(pRow);
    }

    /* 3. Smallest change that matters: synced number box + slider */
    const vRow = mk('div', 'pe-row');
    const vLblText = pe.hasSd ? tr('Smallest change that matters') : tr('Effect size (in SDs)');
    const vLbl = mk('span', 'pe-lbl', vLblText);
    const vMin = pe.pct ? 1 : (pe.hasSd ? Math.max(0.05, Number((pe.sdLead * 0.1).toPrecision(1))) : 0.2);
    const vMax = pe.pct ? Math.max(40, Math.ceil(curVal * 2)) : (pe.hasSd ? Math.max(curVal * 2.5, pe.sdLead * 3) : 2.0);
    const vStep = pe.pct ? 1 : (pe.hasSd ? Math.max(0.05, Number((pe.sdLead * 0.1).toPrecision(1))) : 0.1);
    const vNum = mkNumIn(vMin, Math.max(vMax * 3, 100), vStep, fmt(curVal), vLblText);
    const vValEl = mk('strong', 'pe-val', '');
    const vRange = doc.createElement('input');
    vRange.type = 'range'; vRange.className = 'pe-slider';
    vRange.min = String(vMin); vRange.max = String(vMax); vRange.step = String(vStep); vRange.value = String(curVal);
    vRange.setAttribute('aria-label', vLblText);
    const vTop = mk('div', 'pe-row-top');
    vTop.append(vLbl, vNum, vValEl);
    vRow.append(vTop, vRange);
    controls.append(vRow);

    /* 4. Expected dropout / loss (%) */
    const dRow = mk('div', 'pe-row pe-row-inline');
    const dLbl = mk('span', 'pe-lbl', tr('Expected loss / dropout (%)'));
    const dNum = mkNumIn(0, 50, 1, curDrop, tr('Expected loss / dropout (%)'));
    const dSummary = mk('span', 'pe-hint', '');
    dRow.append(dLbl, dNum, dSummary);
    controls.append(dRow);

    const btn80 = mk('button', 'pe-qbtn', pe.unitsShared ? tr('Fewest for 80%') : tr('Match 80% (8 in 10)')); btn80.type = 'button';
    const btn90 = mk('button', 'pe-qbtn', pe.unitsShared ? tr('Fewest for 90%') : tr('Match 90% (9 in 10)')); btn90.type = 'button';
    const btnRst = mk('button', 'pe-qbtn ghost', tr('Reset')); btnRst.type = 'button';
    quickRow.append(btn80, btn90, btnRst);

    function drawCurve(ev) {
      const W = 360, H = 114, L = 36, R = 12, T = 18, B = 22;
      const plotW = W - L - R, plotH = H - T - B;
      const xMin = 2, xMax = Math.max(ev.kMax, xMin + 2);
      const sx = k => L + ((k - xMin) / (xMax - xMin)) * plotW;
      const sy = p => T + (1 - Math.max(0, Math.min(1, p))) * plotH;
      const pts = ev.curve.map(pt => `${sx(pt.k).toFixed(1)},${sy(pt.p).toFixed(1)}`).join(' ');
      const y80 = sy(0.8), y90 = sy(0.9);
      const cx = sx(Math.min(xMax, Math.max(xMin, ev.k))), cy = sy(ev.power);
      const pPct = Math.min(99, Math.max(1, Math.round(ev.power * 100)));
      const dotColor = ev.power >= 0.8 ? '#0072B2' : '#D55E00';
      const lblY = cy < T + 12 ? T - 5 : cy - 7;
      svgBox.innerHTML = `<svg class="gd-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Interactive statistical power curve" font-family="system-ui, -apple-system, Segoe UI, sans-serif">`
        + `<rect x="${L}" y="${T}" width="${plotW}" height="${(y80 - T).toFixed(1)}" fill="#f0fdf4"/>`
        + `<line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="#94a3b8" stroke-width="1"/>`
        + `<line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="#94a3b8" stroke-width="1"/>`
        + `<line x1="${L}" y1="${y80.toFixed(1)}" x2="${W - R}" y2="${y80.toFixed(1)}" stroke="#16a34a" stroke-width="1.2" stroke-dasharray="4,3"/>`
        + `<line x1="${L}" y1="${y90.toFixed(1)}" x2="${W - R}" y2="${y90.toFixed(1)}" stroke="#0284c7" stroke-width="1" stroke-dasharray="2,3"/>`
        + `<text x="${L - 4}" y="${(y80 + 3).toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="700" fill="#15803d">80%</text>`
        + `<text x="${L - 4}" y="${(y90 + 3).toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="600" fill="#0369a1">90%</text>`
        + `<text x="${L - 4}" y="${(H - B + 3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="#64748b">0%</text>`
        + `<polyline fill="none" stroke="#0072B2" stroke-width="2.2" points="${pts}"/>`
        + `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="${dotColor}" stroke="#ffffff" stroke-width="1.8"/>`
        + `<text x="${Math.min(W - R - 26, Math.max(L + 22, cx)).toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${dotColor}">${pPct}%</text>`
        + `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" font-size="8.8" fill="#475569">${escSvg(pe.unitWord)} ${pe.cross ? 'in total' : 'per group'} (${xMin} to ${xMax})</text>`
        + `</svg>`;
    }

    function update() {
      const ev = pe.evalAt(curK, curVal, { per: curPer, dropPct: curDrop });
      const maxK = Math.max(20, pe.kNow + 6, (ev.k90 || ev.k80 || 12) + 4, curK + 4);
      kRange.max = String(maxK);
      kRange.value = String(Math.min(maxK, curK));
      if (doc.activeElement !== kNum) kNum.value = String(curK);
      if (perRange && perNum) {
        perRange.value = String(Math.min(10, Math.max(Number(perRange.min), curPer)));
        if (doc.activeElement !== perNum) perNum.value = String(curPer);
      }
      if (doc.activeElement !== vNum) vNum.value = String(fmt(curVal));
      if (curVal > Number(vRange.max)) vRange.max = String(Math.ceil(curVal * 1.25));
      vRange.value = String(curVal);
      if (doc.activeElement !== dNum) dNum.value = String(curDrop);

      const pPct = Math.min(99, Math.max(1, Math.round(ev.power * 100)));
      kValEl.textContent = pe.unitsShared && !pe.cross
        ? `${ev.enrollUnits} ${pe.unitWord} = ${ev.enrollSubjects} ${pe.subjWord}`
        : `${ev.enrollSubjects} ${pe.subjWord} total`;
      vValEl.textContent = pe.pct
        ? `% (${fmt(ev.delta)}${pe.unit ? ' ' + pe.unit : ''})`
        : pe.hasSd ? (pe.unit || '') : 'SD';
      dSummary.textContent = ev.extraDrop > 0
        ? tr('+{n} buffer ({tot} enrolled)', { n: ev.extraDrop, tot: ev.enrollSubjects })
        : tr('no extra buffer');

      const statusText = ev.power >= 0.9
        ? tr('Strong power (above 90%, 9 in 10)')
        : ev.power >= 0.8
          ? tr('Meets your 80% target (8 in 10)')
          : tr('Below 80% target (risk of missing a real effect)');
      readout.className = 'pe-readout ' + (ev.power >= 0.8 ? 'ok' : 'low');
      const n80Str = ev.k80 != null ? `${ev.k80}/grp` : 'N/A';
      const n90Str = ev.k90 != null ? `${ev.k90}/grp` : 'N/A';
      const notes = [];
      if (!pe.hasSd) notes.push(tr('Illustrative example only (no earlier SD/SE entered yet).'));
      if (pe.arms > 2) notes.push(tr('Pairwise estimate across {n} arms.', { n: pe.arms }));
      readout.replaceChildren(
        mk('div', 'pe-r1', `${pPct}% ${pe.hasSd ? tr('statistical power') : tr('illustrative power')}: ${statusText}.`),
        mk('div', 'pe-r2', `At ${curPer}/${pe.holderOne || 'unit'}: 80% needs ${n80Str} | 90% needs ${n90Str}.${notes.length ? ' ' + notes.join(' ') : ''}`),
      );

      /* Fewest-subjects finder across housing densities */
      const opt = ev.opt;
      if (opt && pe.unitsShared && !pe.cross && (opt.best80 || opt.best90)) {
        optBox.hidden = false;
        const lines = [];
        lines.push(mk('div', 'pe-opt-h', tr('Fewest {subs} finder (3Rs Reduction)', { subs: pe.subjWord })));
        if (opt.best80) {
          lines.push(mk('div', 'pe-opt-l', `80% power: ${opt.best80.per}/${pe.holderOne} \u00d7 ${opt.best80.k80}/grp = ${opt.best80.totalSubj80} ${pe.subjWord} (${opt.best80.totalUnits80} ${pe.unitWord})`));
        }
        if (opt.best90) {
          lines.push(mk('div', 'pe-opt-l', `90% power: ${opt.best90.per}/${pe.holderOne} \u00d7 ${opt.best90.k90}/grp = ${opt.best90.totalSubj90} ${pe.subjWord} (${opt.best90.totalUnits90} ${pe.unitWord})`));
        }
        optBox.replaceChildren(...lines);
      } else {
        optBox.hidden = true;
      }

      btn80.disabled = pe.unitsShared ? !(opt && opt.best80) : ev.k80 == null;
      btn90.disabled = pe.unitsShared ? !(opt && opt.best90) : ev.k90 == null;
      const changed = curK !== pe.kNow || curPer !== pe.per || Math.abs(curVal - pe.smVal) > 1e-6 || curDrop !== (pe.dropPctNow || 0);
      applyBtn.disabled = !pe.canApply || !changed;
      applyBtn.title = !pe.hasSd
        ? tr('Enter earlier SD/SE numbers first to apply sizing to your study.')
        : pe.arms > 2
          ? tr('Pairwise 2-group estimate only for 3+ arms. Adjust group size on the previous screen.')
          : '';
      drawCurve(ev);
    }

    kRange.oninput = () => { curK = Number(kRange.value); applyMsg.textContent = ''; update(); };
    kNum.oninput = () => { const n = Number(kNum.value); if (Number.isFinite(n) && n >= 2 && n <= 500) { curK = Math.round(n); applyMsg.textContent = ''; update(); } };
    if (perRange && perNum) {
      perRange.oninput = () => { curPer = Number(perRange.value); applyMsg.textContent = ''; update(); };
      perNum.oninput = () => { const n = Number(perNum.value); if (Number.isFinite(n) && n >= (pe.minPer || 1) && n <= 12) { curPer = Math.round(n); applyMsg.textContent = ''; update(); } };
    }
    vRange.oninput = () => { curVal = Number(vRange.value); applyMsg.textContent = ''; update(); };
    vNum.oninput = () => { const n = Number(vNum.value); if (Number.isFinite(n) && n > 0) { curVal = n; applyMsg.textContent = ''; update(); } };
    dNum.oninput = () => { const n = Number(dNum.value); if (Number.isFinite(n) && n >= 0 && n <= 50) { curDrop = Math.round(n); applyMsg.textContent = ''; update(); } };
    btn80.onclick = () => {
      const ev = pe.evalAt(curK, curVal, { per: curPer, dropPct: curDrop });
      if (pe.unitsShared && ev.opt && ev.opt.best80) { curPer = ev.opt.best80.per; curK = ev.opt.best80.k80; applyMsg.textContent = ''; update(); }
      else if (ev.k80 != null) { curK = ev.k80; applyMsg.textContent = ''; update(); }
    };
    btn90.onclick = () => {
      const ev = pe.evalAt(curK, curVal, { per: curPer, dropPct: curDrop });
      if (pe.unitsShared && ev.opt && ev.opt.best90) { curPer = ev.opt.best90.per; curK = ev.opt.best90.k90; applyMsg.textContent = ''; update(); }
      else if (ev.k90 != null) { curK = ev.k90; applyMsg.textContent = ''; update(); }
    };
    btnRst.onclick = () => { curK = Math.max(2, pe.kNow); curPer = pe.per || 1; curVal = pe.smVal; curDrop = pe.dropPctNow || 0; applyMsg.textContent = ''; update(); };
    applyBtn.onclick = () => { pe.apply(curK, curVal, { per: curPer, dropPct: curDrop }); };
    update();

    wrap.append(svgBox, readout, controls, optBox, quickRow, applyRow);
    return wrap;
  }

  let guideShowAll = false, guideStep = 0, lastGuideQid = '', lastGuideSec = '', activeOptGuide = null;
  function renderGuideCard(qid, st, optOverride) {
    if (!guideCol) return;
    if (qid !== lastGuideQid) {
      lastGuideQid = qid;
      guideStep = 0;
      activeOptGuide = null;
    }
    if (optOverride) activeOptGuide = optOverride;
    const base = buildGuideContent(qid, st);
    const data = activeOptGuide ? Object.assign({}, base, activeOptGuide, { isOpt: true }) : base;
    const showMore = guideShowAll || guideStep >= 1 || !!data.isOpt;
    const mk = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

    /* Interactive Power Explorer directly inside right-hand Guide Card on s_picture! */
    const pe = qid === 's_picture' && !data.isOpt && TP() && typeof TP().powerExplorer === 'function' ? TP().powerExplorer() : null;
    if (pe && guideStep === 0) {
      const head = mk('div', 'gd-head');
      head.append(mk('span', 'gd-topic', tr('Interactive power explorer')));
      const acts = mk('div', 'gd-top-acts');
      const popBtn = mk('button', 'gd-tbtn', tr('Expand'));
      popBtn.type = 'button';
      popBtn.onclick = () => {
        const prev = doc.getElementById('qf-pe-modal');
        if (prev) prev.remove();
        const ovl = doc.createElement('div');
        ovl.id = 'qf-pe-modal';
        ovl.setAttribute('role', 'dialog');
        ovl.setAttribute('aria-modal', 'true');
        ovl.setAttribute('aria-label', tr('Interactive power explorer'));
        ovl.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.5);display:flex;align-items:center;justify-content:center;padding:1.25rem;';
        const close = () => { ovl.remove(); doc.removeEventListener('keydown', onEsc); renderGuideCard(qid, st); };
        const onEsc = e => { if (e.key === 'Escape') close(); };
        doc.addEventListener('keydown', onEsc);
        ovl.onclick = e => { if (e.target === ovl) close(); };
        const card = doc.createElement('div');
        card.style.cssText = 'background:var(--nl-card,#fff);color:var(--nl-ink,#0f172a);border:1px solid var(--nl-line,#cbd5e1);border-radius:1rem;width:min(94vw,52rem);max-height:88vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.25);';
        const mh = doc.createElement('div');
        mh.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:1rem 1.25rem;border-bottom:1px solid var(--nl-line,#e2e8f0);';
        mh.append(mk('b', '', tr('Interactive power explorer')));
        const cb = mk('button', 'btn ghost', tr('Close'));
        cb.type = 'button'; cb.onclick = close;
        mh.append(cb);
        const mb = mk('div', 'gd-body pe-body');
        mb.style.cssText = 'padding:1.25rem;overflow:auto;';
        const freshPe = TP() && typeof TP().powerExplorer === 'function' ? TP().powerExplorer() : pe;
        mb.append(buildPowerExplorerNode(freshPe, mk));
        card.append(mh, mb);
        ovl.append(card);
        doc.body.appendChild(ovl);
      };
      const infoBtn = mk('button', 'gd-tbtn', tr('About 80% vs 90%'));
      infoBtn.type = 'button';
      infoBtn.onclick = () => { guideStep = 1; renderGuideCard(qid, st); };
      acts.append(popBtn, infoBtn);
      head.append(acts);
      const body = mk('div', 'gd-body pe-body');
      body.append(buildPowerExplorerNode(pe, mk));
      guideCol.replaceChildren(head, body);
      return;
    }

    const head = mk('div', 'gd-head');
    head.append(mk('span', 'gd-topic', tr(data.topic || 'Question guide')));
    const topBtns = mk('div', 'gd-top-acts');
    if (pe) {
      const backExp = mk('button', 'gd-tbtn on', tr('Back to explorer'));
      backExp.type = 'button';
      backExp.onclick = () => { guideStep = 0; guideShowAll = false; renderGuideCard(qid, st); };
      topBtns.append(backExp);
    }
    if (data.isOpt) {
      const backQ = mk('button', 'gd-tbtn', tr('Back to question'));
      backQ.type = 'button';
      backQ.onclick = () => { activeOptGuide = null; renderGuideCard(qid, st); };
      topBtns.append(backQ);
    }
    const allBtn = mk('button', 'gd-tbtn' + (guideShowAll ? ' on' : ''), tr(guideShowAll ? 'Compact view' : 'Always expand'));
    allBtn.type = 'button';
    allBtn.setAttribute('aria-pressed', String(guideShowAll));
    allBtn.onclick = () => { guideShowAll = !guideShowAll; renderGuideCard(qid, st); };
    topBtns.append(allBtn);
    head.append(topBtns);

    const body = mk('div', 'gd-body');
    const sec1 = mk('section', 'gd-sec');
    sec1.append(mk('h3', 'gd-h', tr('What we are asking')), mk('p', 'gd-p', data.ask));
    if (data.example) sec1.append(mk('p', 'gd-ex', data.example));
    if (data.bestPractice && !showMore) sec1.append(mk('p', 'gd-bp', data.bestPractice));
    body.append(sec1);

    if (showMore) {
      if (data.why) {
        const sec2 = mk('section', 'gd-sec gd-more');
        sec2.append(mk('h3', 'gd-h', tr('Why this matters')), mk('p', 'gd-p', data.why));
        if (data.bestPractice) sec2.append(mk('p', 'gd-bp', data.bestPractice));
        body.append(sec2);
      }
      if (data.diagram) {
        const svgHtml = guideDiagram(data.diagram, data.ctx || { subject: 'subject', subjects: 'subjects', holder: 'container', holders: 'containers', givenShort: 'Treatment', ctrlShort: 'Control' });
        if (svgHtml) {
          const fig = mk('div', 'gd-diag');
          fig.innerHTML = svgHtml;
          body.append(fig);
        }
      }
    }

    const foot = mk('div', 'gd-foot');
    if (!guideShowAll && !data.isOpt && (data.why || data.diagram)) {
      const moreLbl = guideStep >= 1
        ? tr('Hide details')
        : data.diagram ? tr('Show why this matters & diagram') : tr('Show why this matters');
      const moreBtn = mk('button', 'gd-more-btn', moreLbl);
      moreBtn.type = 'button';
      moreBtn.onclick = () => { guideStep = guideStep >= 1 ? 0 : 1; renderGuideCard(qid, st); };
      foot.append(moreBtn);
    }
    guideCol.replaceChildren(head, body, foot.childNodes.length ? foot : '');
  }
  function expandGuide() {
    guideStep = 1;
    const T = TP(), st = T && T.state && T.state(), fl = T && T.flow && T.flow();
    const qid = (packHost && !packHost.hidden) ? 'pack' : (st && fl ? fl[st.at] : lastGuideQid);
    renderGuideCard(qid, st);
    if (guideCol) {
      guideCol.classList.remove('gd-pulse');
      void guideCol.offsetWidth;
      guideCol.classList.add('gd-pulse');
    }
  }
  function renderProgressAndGuide(q, st) {
    if (inPanel()) {
      stepBar.hidden = true;
      transBar.hidden = true;
      guideCol.hidden = true;
      return;
    }
    stepBar.hidden = false;
    guideCol.hidden = false;
    if (!q) return;
    const onPack = !!(packHost && !packHost.hidden);
    const qid = onPack ? 'pack' : (q.id || '');
    showName(qid);
    const secId = onPack ? 's1' : (q.section || 's1');
    const curIdx = GUIDE_SECS.findIndex(s => s.id === secId);
    const activeIdx = curIdx >= 0 ? curIdx : 0;
    const sub = GUIDE_SUB[qid] || '';
    const mk = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

    /* 1. Calm 4-part top step strip */
    const stepsWrap = mk('div', 'qf-step-list');
    GUIDE_SECS.forEach((s, i) => {
      const stateCls = i < activeIdx ? 'done' : i === activeIdx ? 'on' : '';
      const item = mk('div', 'qf-step ' + stateCls);
      item.append(mk('span', 'qf-step-num', i < activeIdx ? '\u2713' : String(s.n)), mk('span', 'qf-step-lbl', tr(s.title)));
      stepsWrap.append(item);
    });
    const subEl = sub ? mk('span', 'qf-step-sub', tr(sub)) : null;
    stepBar.replaceChildren(stepsWrap, subEl || '');

    /* 2. Gentle 1-line transition cue when moving into a new section */
    if (lastGuideSec && secId !== lastGuideSec && curIdx > 0) {
      transBar.textContent = tr(GUIDE_SECS[curIdx].intro);
      transBar.hidden = false;
    } else if (!lastGuideSec || secId === lastGuideSec) {
      if (qid !== lastGuideQid) transBar.hidden = true;
    }
    lastGuideSec = secId;

    /* 3. Consistent fixed-size right-hand Guide Card */
    renderGuideCard(qid, st);
  }

  function enhanceQuestionScreen() {
    hideQPop();
    const main = doc.getElementById('main'); if (!main) return;
    const T = TP(), st = T && T.state && T.state(), fl = T && T.flow && T.flow();
    const qid = st && fl ? fl[st.at] : '';
    const inPanel = !!(main.closest && main.closest('#rpanel'));
    /* 0. Per-option (i) buttons on o_form that load concrete examples straight into the right-hand Guide Card (never covering buttons) */
    if (qid === 'o_form' && !inPanel) {
      for (const ans of main.querySelectorAll('.ans[data-opt]')) {
        if (ans.querySelector('.qi-btn')) continue;
        const oid = ans.getAttribute('data-opt') || '';
        const info = FORM_OPT_EXAMPLES[oid];
        if (!info) continue;
        const ib = doc.createElement('button'); ib.type = 'button'; ib.className = 'qi-btn';
        ib.setAttribute('aria-label', tr('Example for {x}', { x: info.topic }));
        ib.title = tr('Show example on the right');
        ib.innerHTML = (root.TallyIcons && root.TallyIcons.svg ? root.TallyIcons.svg('info') : 'i');
        const showEx = e => {
          if (e) { e.stopPropagation(); e.preventDefault(); }
          renderGuideCard(qid, st, info);
          if (guideCol) { guideCol.classList.remove('gd-pulse'); void guideCol.offsetWidth; guideCol.classList.add('gd-pulse'); }
        };
        ib.addEventListener('click', showEx);
        ans.appendChild(ib);
      }
    }
    /* 1. Hover (i) examples on o_measures options (plain neutral pack only, never overriding domain overlays) */
    if (qid === 'o_measures' && st && st.pack === NEUTRAL && !(st.answers && st.answers.n_domain && st.answers.n_domain.id)) {
      for (const ans of main.querySelectorAll('.ans')) {
        if (ans.querySelector('.qi-btn')) continue;
        const optId = ans.getAttribute('data-opt') || '';
        const txt = (ans.textContent || '').trim();
        const hit = MEAS_HINTS.find(([id, re]) => (optId && optId === id) || re.test(txt));
        if (!hit) continue;
        const ib = doc.createElement('button'); ib.type = 'button'; ib.className = 'qi-btn';
        ib.setAttribute('aria-label', tr('Examples for {x}').replace('{x}', hit[2]));
        ib.innerHTML = (root.TallyIcons && root.TallyIcons.svg ? root.TallyIcons.svg('info') : '');
        ib.addEventListener('mouseenter', () => showQPop(ib, tr(hit[2]), tr(hit[3]), hit[4]));
        ib.addEventListener('focus', () => showQPop(ib, tr(hit[2]), tr(hit[3]), hit[4]));
        ib.addEventListener('mouseleave', hideQPop);
        ib.addEventListener('blur', hideQPop);
        ib.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); showQPop(ib, tr(hit[2]), tr(hit[3]), hit[4]); });
        ans.appendChild(ib);
      }
    }
    /* 1b. On o_differs, add plain-language examples using the active pack's (or domain overlay's) own subject word */
    if (qid === 'o_differs') {
      const ab = T && T.about ? T.about() : null;
      const pk = (ab && ab.pack) || (root.TRIAL_PACKS && st && st.pack && root.TRIAL_PACKS[st.pack]);
      const subs = (pk && pk.words && pk.words.subjects) || tr('subjects');
      const notes = {
        yes: tr('For example: a drug, diet, dose, fertiliser, or intervention applied to some {s}.', { s: subs }),
        no: tr('Choose this if all {s} are treated the same (such as comparing Female vs Male, strains, or tracking changes over time).', { s: subs }),
      };
      for (const ans of main.querySelectorAll('.ans[data-opt]')) {
        const oid = ans.getAttribute('data-opt') || '';
        if (!notes[oid] || ans.querySelector('.onote')) continue;
        const sub = doc.createElement('span'); sub.className = 'onote';
        sub.textContent = notes[oid];
        ans.appendChild(sub);
      }
    }
    /* 1c. On o_given ("What is it called?"), only override in the Datasheet right panel (where o_form is skipped)
       so the full Plan page keeps the clean treatment-substance prompt for multi-dose follow-up */
    if (qid === 'o_given' && inPanel) {
      const isDone = !!(st && st.answers && st.answers.g_data && ['collected', 'seen'].includes(st.answers.g_data.id));
      const h = main.querySelector('#qh, h1');
      if (h) h.textContent = tr(isDone ? 'What treatment or intervention did they get?' : 'What treatment or intervention will they get?');
      if (h && !main.querySelector('.qlead.ogiven-lead')) {
        const lead = doc.createElement('p'); lead.className = 'soft qlead ogiven-lead';
        lead.textContent = tr('Name the substance, diet, drug, or treatment itself (for example: sugar, caffeine, compound X).');
        h.after(lead);
      }
      const tin = main.querySelector('#t-in');
      if (tin) tin.placeholder = tr('e.g. diet supplement, caffeine, drug A');
      const box = main.querySelector('.answers');
      if (box && !box.querySelector('[data-no-treat]')) {
        const escBtn = doc.createElement('div');
        escBtn.className = 'ans';
        escBtn.setAttribute('role', 'button');
        escBtn.tabIndex = 0;
        escBtn.dataset.noTreat = '1';
        escBtn.textContent = tr('No treatment was given');
        const sub = doc.createElement('span'); sub.className = 'onote';
        sub.textContent = tr('I am comparing existing groups (such as Female vs Male) or measurements over time.');
        escBtn.appendChild(sub);
        const switchToNo = () => {
          if (!T || !st) return;
          st.answers.o_differs = { id: 'no' };
          delete st.answers.o_given;
          delete st.answers.o_usual;
          if (root.TRIAL_HOST && root.TRIAL_HOST.save) root.TRIAL_HOST.save(st);
          const nb = main.querySelector('[data-act=next]');
          if (nb) { nb.disabled = false; nb.click(); }
          else if (typeof T.redraw === 'function') T.redraw();
        };
        escBtn.addEventListener('click', switchToNo);
        escBtn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchToNo(); } });
        box.appendChild(escBtn);
      }
    }
    /* 2. On o_cross, put "No, each has one or the other" first (keeping unsure cleanly at the end) */
    if (qid === 'o_cross') {
      const box = main.querySelector('.answers');
      const one = box && [...box.querySelectorAll('.ans')].find(a => /no,\s*each has one/i.test(a.textContent || ''));
      if (box && one && box.firstElementChild !== one) box.prepend(one);
    }
  }
  listeners.push(() => { if (!atEnd()) enhanceQuestionScreen(); });

  /* the shell calls sync() whenever the questions view comes up: the engine then holds the open project's run */
  function sync() {
    const T = TP(), st = T && T.state && T.state(), fl = T && T.flow && T.flow();
    const curQid = st && fl ? fl[st.at] : '';
    showName(curQid);
    if (!T || !T.reopen) return;
    if (pid() !== held) T.reopen();
    else if (!atEnd()) renderFieldSide();
  }
  const finished = id => { const i = id || pid(); if (!i || !TP()) return false; const r = read(i); return (TP().placeOf ? TP().placeOf(r) : r.at) >= endAt(); };   /* a run saved before screens were added: its place as the engine reads it (engine.js remap) */
  /* a pencil on the plan: that question again; "Back to where I was" (the engine's own) returns to the plan */
  function goto(id) { if (pid() !== held) TP().reopen(); if (TP().flow().includes(id)) TP().goto(id); root.TallyApp.show('questions'); }
  /* The field pack of project `id`'s run is set to `pack`, or cleared with null (field.js setSheet: the field chosen
     later from the Labels bar). Only the pack changes: the answers and the place in the questions stay. Where the
     engine holds that run, its own state is changed and drawn again, in the new words. -> true when it changed */
  function setPack(id, pack) {
    const want = typeof pack === 'string' && own(root.TRIAL_PACKS, pack) ? pack : null;
    if (!id) return false;
    if (TP() && TP().state && held === id) {
      const st = TP().state(); if ((st.pack || null) === want) return false;
      st.pack = want; root.TRIAL_HOST.save(st); TP().redraw(); return true;
    }
    let has = false; try { has = root.localStorage.getItem(KEY + id) !== null; } catch { has = false; }
    if (!has && !want) return false;
    const o = read(id); if ((o.pack || null) === want) return false;
    o.pack = want; write(id, o); return true;
  }
  /* The ticks project `id`'s own field question kept are set to `ids`, or dropped with null (field.js setSheet: the user chose a field in the Labels bar). -> true when they changed */
  function setFields(id, ids) {
    if (!id) return false;
    let has = false; try { has = root.localStorage.getItem(KEY + id) !== null; } catch { has = false; }
    if (!has) return false;
    const o = read(id), was = Array.isArray(o.fields) ? o.fields.length : 0, now = Array.isArray(ids) ? ids.filter(v => typeof v === 'string').slice(0, 64) : [];
    if (!was && !now.length) return false;
    if (now.length) o.fields = now; else delete o.fields;
    write(id, o); if (now.length) ticksOf[id] = now.slice(); else delete ticksOf[id];
    return true;
  }
  /* the band follows the screen on view: on a Tally screen outside the questions it holds that screen's own comment (key "tally:<view>"); the questions keep the engine's own */
  let lastV = 'home';
  function bandScreen(v) {
    lastV = v;
    if (!bandEl) return;
    if (root.TallySendBack && pid()) root.TallySendBack.see(pid(), v);
    const note = doc.getElementById('note'), out = v !== 'questions';
    bandEl.classList.toggle('out', out);
    if (!out) { if (note.dataset.id && note.dataset.id.startsWith(OUT) && TP() && TP().redraw) TP().redraw(); return; }
    const id = OUT + v, notes = (TP() && TP().state && TP().state().notes) || {};
    note.dataset.id = id; note.value = notes[id] || ''; doc.getElementById('note-id').textContent = id;
    const m = doc.getElementById('band-msg'); if (m) m.textContent = '';
  }
  if (bandEl) root.addEventListener('load', () => bandScreen(lastV));   // after the engine's start-up has drawn its own screen
  /* a comment on a Tally screen outside the questions is kept as a visit row of the engine (screen "tally:<view>"), so its own Copy all and Save results
     list it unchanged; this runs before the engine's own input handler, whose save() then keeps it */
  if (bandEl) doc.getElementById('note').addEventListener('input', e => {
    const k = String(e.target.dataset.id); if (!k.startsWith(OUT) || !TP() || !TP().state) return;
    const vs = TP().state().visits, row = vs.find(v => v.screen === k), mk = () => ({ screen: k, section: 'Tally', visit: 1, time: Date.now(), active: 0, idle: 0, back: 0, next: 0, anyway: 0, answer: '', changed: 'no', rage: 0, rageOn: '', tap: '', unclear: '', confusing: '', comment: e.target.value });
    if (row) row.comment = e.target.value; else vs.push(mk());
    /* before the engine has loaded this project's run it saves nowhere: the comment goes into the project's stored run itself */
    const id = pid(); if (id && id !== held) { const o = read(id); o.notes = o.notes || {}; o.notes[k] = e.target.value; o.visits = (o.visits || []).filter(v => v.screen !== k).concat(e.target.value ? [mk()] : []); write(id, o); }
  });
  root.TallyQuestions = {
    bandScreen,
    sync, onShown: f => listeners.push(f), finished, goto, planFields, setPack, setFields,
    fieldCatalog, searchFields, buildFieldPatchObject, openFieldPatchBuilder, exportFieldPatch, speciesTemplateMarkdown,
    openFieldPatchesMenu, closeFieldPatchesMenu, activeFieldSummary, downloadSpeciesDoc, expandGuide,
    pendingQuestions, allStudyQuestions, buildAdvisorReviewObject, checkAdvisorReview, downloadAdvisorReview, importAdvisorReview, pickAndImportAdvisorReview,
    advisorMarkdown, advisorDocxBlocks, downloadAdvisorDocx, downloadAdvisorMd, openAdvisorDialog,
    handOver, perGroup, chosenTotal, started: id => { const o = read(id || pid()); return !!o.pack || Object.keys(o.answers || {}).length > 0; },
    open: () => { root.TallyApp.show('questions'); },
    state: id => read(id || pid()),
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
