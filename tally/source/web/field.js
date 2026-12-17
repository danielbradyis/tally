/* Tally field of research (Oscail Office), design key title-row-b (released 27 Nov 2026; words:
   docs/jobs/question-flow/FLOW.md "Version 6, final"; groups: Horizon Europe, docs/TALLY_BRIEF.md).
   Asked once, in a window, when the user starts "Tally stats" and no field is set (Daniel, 27 Nov 2026: "when they
   click on Use Tally, it should pop up there with a window saying which field of research do you work in. And then
   group them by science ... if they don't want to answer it, they can just close the window").
   Kept on this computer: localStorage "tally.field" (an internal name that never changes) = { v: 2, fields: [ids in the order
   ticked], skipped }. An id is a domain, a panel or a study of the field tree (shared/field-chooser/field-tree.json, two levels
   under the three domains); the first tick with a study this build has a word list for is the primary one: its words are the
   project's. A v1 record ({ v: 1, field, skipped }, the six old fields) is read by the table LEGACY below.
   Where the primary study is one of the question engine's field packs (qflow.js), a new sheet starts with that pack's words,
   so "What do you work with?" is not asked again. The Labels bar of the datasheet shows the field once, as a quiet
   button that opens the window again: the only place to set the field later, also after Skip, until Tally stats has
   a dashboard (scope page Q143 b, 28 Nov 2026). A choice made there is also the open sheet's (setSheet).
   This file also holds the field pack format, its checker and the neutral pack (below, "The field pack format").
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (x, v) => root.TALLY_T.tr(x, v);
  /* The six old fields of the v1 record (before the field tree): id, name, the field packs it maps to, living things or not.
     Kept so that an old record can be read (LEGACY below); the window no longer draws them. */
  const GROUPS = [
    { id: 'life', name: 'Life sciences', living: true, subs: [['animals', 'Animals', ['mice', 'flies', 'silkworms']], ['plants', 'Plants', ['plants']], ['cells', 'Cells', ['cells']], ['microbes', 'Microbes', []], ['ecology', 'Ecology', []]] },
    { id: 'medicine', name: 'Medicine and health', living: true, subs: [] },
    { id: 'physical', name: 'Physical sciences and engineering', living: false, subs: [['chemistry', 'Chemistry', []], ['physics', 'Physics', []], ['earth', 'Earth and space', []], ['materials', 'Materials', []], ['engineering', 'Engineering', []]] },
    { id: 'social', name: 'Social sciences', living: false, subs: [['psychology', 'Psychology', ['psychology']], ['education', 'Education', ['education']], ['economics', 'Economics', []], ['sociology', 'Sociology', []]] },
    { id: 'humanities', name: 'Humanities', living: false, subs: [['linguistics', 'Linguistics, including corpus linguistics', []], ['other', 'Other', []]] },
    { id: 'else', name: 'Something else', living: true, subs: [] }];
  /* every old choice: "life.animals", "medicine", ... -> { id, name, group, packs, living } */
  const CHOICES = new Map();
  for (const g of GROUPS) {
    if (!g.subs.length) CHOICES.set(g.id, { id: g.id, name: g.name, group: g.name, packs: [], living: g.living });
    for (const [id, name, packs] of g.subs) CHOICES.set(g.id + '.' + id, { id: g.id + '.' + id, name, group: g.name, packs, living: g.living });
  }
  const LIVING_PACKS = ['mice', 'flies', 'silkworms', 'plants', 'cells'];
  /* The table that reads a v1 record: each old field and what it is in the field tree, always a list of one. A study when the old
     field was exactly one word list; a panel, with NO study ticked, when it held several lists or none (never an invented tick).
     "Something else" is no tick: it is Skip. The panels are Tally's choice, to be checked by the manager. */
  const LEGACY = {
    'life.animals': ['LS2'], 'life.plants': ['plants'], 'life.cells': ['cells'], 'life.microbes': ['LS6'], 'life.ecology': ['LS8'],
    medicine: ['LS7'],
    'physical.chemistry': ['PE4'], 'physical.physics': ['PE3'], 'physical.earth': ['PE10'], 'physical.materials': ['PE11'], 'physical.engineering': ['PE8'],
    'social.psychology': ['psychology'], 'social.education': ['education'], 'social.economics': ['SH1'], 'social.sociology': ['SH3'],
    'humanities.linguistics': ['SH4'], 'humanities.other': ['SH8'],
    else: [] };
  const KEY = 'tally.field';
  const MAX_TICKS = 64;
  /* the field tree (window.OSCAIL_FIELD_TREE, shared/field-chooser) by id: { id, kind: domain | panel | study, name, domain, pack } */
  let index = null;
  function tree() {
    if (index) return index;
    index = new Map();
    const T = root.OSCAIL_FIELD_TREE;
    if (!isObj(T) || T.v !== 1 || !Array.isArray(T.domains)) return index;
    for (const d of T.domains) {
      index.set(d.id, { id: d.id, kind: 'domain', name: d.name, domain: d.id, pack: null });
      for (const p of d.panels) {
        index.set(p.id, { id: p.id, kind: 'panel', name: p.name, domain: d.id, pack: null });
        for (const s of p.studies) index.set(s.id, { id: s.id, kind: 'study', name: s.name, domain: d.id, pack: s.pack || s.id });   // a study names its word list; by default the list has the study's id
      }
    }
    return index;
  }
  const entry = id => tree().get(id) || null;
  /* the ticks that are in the tree: no id twice, none that is not a name of the tree */
  const clean = list => { const out = []; for (const id of Array.isArray(list) ? list : []) if (typeof id === 'string' && tree().has(id) && !out.includes(id) && out.length < MAX_TICKS) out.push(id); return out; };
  let mem = null;
  /* a record that is not v1 or v2, or is damaged, counts as nothing chosen; reading never writes (a v1 record stays as it is until the next tick) */
  function read() {
    if (mem) return mem;
    let o = null; try { o = JSON.parse(root.localStorage.getItem(KEY) || 'null'); } catch { o = null; }
    mem = { fields: [], skipped: false };
    if (isObj(o) && o.v === 2) mem = { fields: clean(o.fields), skipped: o.skipped === true };
    else if (isObj(o) && o.v === 1) { const old = typeof o.field === 'string' && has(LEGACY, o.field) ? o.field : null; mem = { fields: old ? clean(LEGACY[old]) : [], skipped: o.skipped === true || old === 'else' }; }
    return mem;
  }
  /* another tab chose its fields: read again at the next use (job two-tabs) */
  if (root.addEventListener) root.addEventListener('storage', e => { if (e.key === KEY || e.key === null) mem = null; });
  function write(o) { mem = o; try { root.localStorage.setItem(KEY, JSON.stringify({ v: 2, fields: o.fields, skipped: o.skipped })); } catch { /* no storage: lasts this visit */ } }
  const fields = () => read().fields.slice();
  /* the primary field, as { id, name, group, packs, living }: the first tick (living: a study whose word list is of living things; a panel or domain is no study) */
  function chosen() {
    const e = entry(read().fields[0]); if (!e) return null;
    const d = tree().get(e.domain);
    return { id: e.id, name: e.name, group: d ? d.name : '', packs: e.pack ? [e.pack] : [], living: e.kind === 'study' && LIVING_PACKS.includes(e.pack) };
  }
  const need = () => { const o = read(); return !o.fields.length && !o.skipped; };
  /* the ticks, in the order given; an unknown id is dropped */
  const setFields = ids => { const f = clean(ids); write({ fields: f, skipped: false }); return f.slice(); };
  const skip = () => write({ fields: [], skipped: true });
  /* one field by its id in the tree, or by an old id ("life.plants"): the same as setFields with that one tick; "else" is Skip */
  const choose = id => { if (id === 'else') return skip(); const f = clean(has(LEGACY, id) ? LEGACY[id] : [id]); if (f.length) write({ fields: f, skipped: false }); };
  const packsKnown = () => { const k = root.TRIAL_PACKS; return k && typeof k === 'object' && !Array.isArray(k) ? k : {}; };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  /* the word list this build has for a study, else null */
  const packOf = id => { const e = entry(id); return e && e.kind === 'study' && has(packsKnown(), e.pack) ? e.pack : null; };
  /* the word lists of the ticked studies that this build has, in tick order, each list once (the same list under two panels counts once) */
  const packs = () => { const out = []; for (const id of read().fields) { const p = packOf(id); if (p && !out.includes(p)) out.push(p); } return out; };
  /* the first study: the first tick this build has a word list for; its words are the project's. Un-ticking it makes the next one first. */
  const first = () => packs()[0] || null;
  /* the run record of project `pid` (qflow.js: the pack, the project's own ticks, the answers), or null; the open project is `openId()` */
  function runOf(pid) {
    let o = null; try { o = JSON.parse(root.localStorage.getItem('tally.questions.v1.p.' + pid) || 'null'); } catch { o = null; }
    return isObj(o) ? o : null;
  }
  const openId = () => { const P = root.TallyProjects; return P && P.currentId && P.project() ? P.currentId() : null; };
  /* the field pack of the open sheet's questions, when one is set (qflow.js keeps it with the project's run) */
  function projectPack() {
    const o = openId() ? runOf(openId()) : null;
    return o && typeof o.pack === 'string' && has(packsKnown(), o.pack) ? o.pack : null;
  }
  /* the ticks the open project goes by: the ones made on its own field question (kept with its run, for this project only), else the user's */
  function projectFields() {
    const o = openId() ? runOf(openId()) : null;
    return o && Array.isArray(o.fields) && o.fields.length ? clean(o.fields) : fields();
  }
  /* the names of the Labels bar's chip: the sheet's own field pack first ("Mice"; an older sheet may differ from the user's first tick), then
     the project's other ticks in the order ticked, each once; the neutral pack is no field */
  function names() {
    const out = [], seen = new Set(), add = (key, name) => { if (typeof name === 'string' && name && !seen.has(key)) { seen.add(key); out.push(tr(name)); } };
    const p = projectPack(); if (p && p !== NEUTRAL_ID) add(p, packsKnown()[p].name);
    for (const id of projectFields()) { const e = entry(id); if (e) add(e.pack || id, e.name); }
    return out;
  }
  /* what the Labels bar shows after "Field:": the first two names, then "+2" for the rest */
  function label() { const n = names(); return n.length > 2 ? n.slice(0, 2).join(' · ') + ' ' + tr('+{n}', { n: n.length - 2 }) : n.join(' · '); }
  /* the answer of the open project to "What are you studying?" (question n_kind, tools/session-tester/questions.json), as its entry of `kinds`, else null */
  function projectKind() {
    const o = openId() ? runOf(openId()) : null, a = o && isObj(o.answers) ? o.answers.n_kind : null, K = root.TRIAL_QUESTIONS && root.TRIAL_QUESTIONS.kinds;
    return isObj(a) && typeof a.id === 'string' && isObj(K) && has(K, a.id) && isObj(K[a.id]) ? K[a.id] : null;
  }
  /* are the species and strain rows offered? Not by default (Daniel, 1 Dec 2026: most fields of research have none). Yes when the sheet's word list is
     of living things; for plain words, when the answer to "What are you studying?" says animals, cells or plants (kinds.<answer>.species); with no
     sheet pack yet, when the first study is a living one. A column that already holds a species or strain keeps the rows (sheet.js labelFields). */
  function living() {
    const p = projectPack(); if (p && p !== NEUTRAL_ID) return LIVING_PACKS.includes(p);
    const k = p ? projectKind() : null; if (k) return k.species === true;
    const f = p ? null : first(); return !!f && LIVING_PACKS.includes(f);
  }
  /* a new sheet of project `pid` starts with the first study's pack (the record qflow.js reads; the same as a link with
     field= writes, panel.js); a sheet that has a run is never changed */
  function apply(pid) {
    const p = first(); if (!p || !pid) return false;
    const k = 'tally.questions.v1.p.' + pid;
    if (root.TallyProjects && root.TallyProjects.draft && !root.TallyProjects.draft.may(pid)) return false;   /* the untouched launch project (project.js) */
    try { if (root.localStorage.getItem(k)) return false; root.localStorage.setItem(k, JSON.stringify({ visits: [], pack: p, at: 1 })); } catch { return false; }
    return true;
  }

  /* A field chosen later, from the Labels bar, is the open sheet's too, but only when the sheet's pack is no longer among the ticks: then it takes
     the first study's pack, or, when no tick has a word list, the neutral pack (plain words). It never writes null: a sheet that has no pack yet is
     left to its own field question. The ticks the sheet's own question kept are dropped: the ticks now are the user's. Only the wording of the
     questions changes: the answers already given stay. qflow.js does it where the question engine holds the run (the page); without it, the
     run's record is changed here. -> true when the sheet's pack changed */
  function setSheet(pid) {
    if (!pid) return false;
    const Q = root.TallyQuestions, k = 'tally.questions.v1.p.' + pid;
    let o = null; try { const raw = root.localStorage.getItem(k); o = raw === null ? null : JSON.parse(raw); } catch { return false; }   // a record that cannot be read is left alone
    if (!isObj(o)) o = null;
    if (o && o.fields) { delete o.fields; if (Q && Q.setFields) Q.setFields(pid, null); else try { root.localStorage.setItem(k, JSON.stringify(o)); } catch { /* lasts this visit */ } }
    const now = o && typeof o.pack === 'string' ? o.pack : null, ps = packs();
    if (now && ps.includes(now)) return false;
    const want = ps[0] || (now ? NEUTRAL_ID : null); if (!want || want === now) return false;
    if (Q && Q.setPack) return Q.setPack(pid, want);
    if (root.TallyProjects && root.TallyProjects.draft && !root.TallyProjects.draft.may(pid)) return false;
    try { root.localStorage.setItem(k, JSON.stringify(Object.assign(o || { visits: [], at: 1 }, { pack: want }))); } catch { return false; }
    return true;
  }

  /* the window: one question over the field chooser (shared/field-chooser: a tree of fields with a search box, several ticks allowed), Choose
     and Skip. Closing it (Escape) is Skip. Opened again from the Labels bar, the ticks of before (the open project's own, else the user's) are shown in the order they were made, and
     Skip or Escape leaves them as they are. `done(fields, chose)` runs after either. */
  let open = null;
  function ask(done) {
    const doc = root.document, U = root.UI, el = (...a) => U.el(...a), C = root.OscailFieldChooser;
    if (open) return;
    if (!C || !tree().size) { if (done) done(fields(), false); return; }   // a page without the chooser or its tree has nothing to ask
    let ticks = projectFields();   // the open project's own ticks when its field question kept some, else the user's
    const finish = how => { if (!open) return; const d = open, chose = how === 'choose' && ticks.length > 0; open = null; if (chose) setFields(ticks); else if (!read().fields.length) skip(); if (d.open) d.close(); d.remove(); if (done) done(fields(), chose); };
    const go = el('button', { type: 'button', class: 'fbtn primary', 'data-act': 'choose', text: tr('Choose'), disabled: !ticks.length, onclick: () => finish('choose') });
    syncOwn();
    const mk = () => C.create({ doc, tree: root.OSCAIL_FIELD_TREE, tr, ticked: ticks, onChange: t => { ticks = t; go.disabled = !t.length; }, onEscape: () => finish('skip') });
    let chooser = mk();
    /* the user's own word lists: one quiet button, one plain sentence when a file is refused, and each list with a way to remove it */
    const msg = el('p', { class: 'fown-msg', role: 'status' }), lists = el('ul', { class: 'fown-list' });
    const pick = el('input', { type: 'file', accept: '.json,application/json', 'data-act': 'own-file' }); pick.hidden = true;
    const redraw = () => { ticks = ticks.filter(id => tree().has(id)); go.disabled = !ticks.length; const c = mk(); chooser.el.replaceWith(c.el); chooser = c; showOwn(); };
    const showOwn = () => lists.replaceChildren(...Object.values(ownRead()).map(p => el('li', {},
      el('span', { text: p.name }), el('button', { type: 'button', class: 'fown-btn', 'data-act': 'own-remove', 'data-id': p.id, text: tr('Remove'), 'aria-label': tr('Remove {name}', { name: p.name }), onclick: () => { ownRemove(p.id); msg.textContent = ''; redraw(); } }))));
    pick.addEventListener('change', async () => {
      const f = pick.files && pick.files[0]; pick.value = ''; if (!f) return;
      let text = ''; if (f.size <= OWN_MAX_BYTES) { try { text = await f.text(); } catch { text = ''; } }
      const r = f.size > OWN_MAX_BYTES ? { ok: false, why: tr('This file is too big to be a word list.') } : ownAdd(text);
      msg.textContent = r.ok ? '' : r.why;
      if (r.ok) { if (!ticks.includes(r.id)) ticks = ticks.concat(r.id); redraw(); }
    });
    const load = el('button', { type: 'button', class: 'fown-btn', 'data-act': 'own-load', text: tr('Load my own word list'), onclick: () => pick.click() });
    const own = el('div', { class: 'fown' }, load, pick, msg, lists); showOwn();
    const d = el('dialog', { class: 'fwin', 'aria-labelledby': 'fwin-h' },
      el('h1', { id: 'fwin-h', text: tr('Which field of research do you work in?') }), chooser.el, own,
      el('div', { class: 'fbtns' }, el('button', { type: 'button', class: 'fbtn', 'data-act': 'skip', text: tr('Skip'), onclick: () => finish('skip') }), go));
    d.addEventListener('cancel', e => { e.preventDefault(); finish('skip'); });
    open = d; doc.body.append(d);
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    chooser.focus();
  }

  /* ---- The field pack format, version 1 (job field-packs-g, 28 Nov 2026; docs/jobs/hard-to-change/BEFORE-BUILD.md
     item 6; the same rules as a JSON Schema: source/web/field-pack.schema.json, kept in step by tests/field-packs.test.mjs).
     A field pack is one JSON object: the words and answer lists the questions use for one kind of study.
       format   the version of this format (1). A pack of a later format is not read: the neutral pack is used.
       version  the pack's own version, a whole number from 1, raised whenever any of its words changes.
       id, name, field, words, features, measures, given_forms, default_per_holder, large_n: always there.
       added    other species or subjects a study of this pack also has, each with its own words (Daniel, 28 Nov
                2026: the field sets the pictures and the main words; "the user picks the main one (for example the
                mouse) and adds others with their own words (for example Plasmodium)").
     A pack is a file someone else may have written ("my own field"), so it is checked before any of it is used:
     checkPack never throws, takes no name that could reach an object's prototype, and passes only text, numbers,
     true and false. The neutral pack below is part of this file, so a pack that is missing or broken always has
     plain words to fall back to. ---- */
  const PACK_FORMAT = 1, NEUTRAL_ID = 'neutral', MAX_TEXT = 2000, MAX_LINE = 200, MAX_LIST = 50, MAX_ADDED = 12;   // the sizes of the session files' own check
  const PACK_ID = /^[a-z][a-z0-9-]{0,39}$/, NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
  /* no name an object already carries (toString, constructor, __proto__ ...) is taken as a key or an id, so no lookup by a
     name from a pack can reach a built-in function (the same rule as the session files: tools/session-tester/session.js) */
  const NEVER = ['prototype'].concat(Object.getOwnPropertyNames(Object.prototype));
  const OPTION = { need: { id: 'name', label: 'line' }, may: { made: 'flag', note: 'text' } };
  const SPEC = {
    need: { format: 'format', version: 'count', id: 'packid', name: 'line', field: 'line', words: 'words', features: 'features', measures: 'measures', given_forms: 'forms', default_per_holder: 'count', large_n: 'count' },
    may: { line_options: 'options', source_options: 'options', holder_diff_options: 'options', related_options: 'options', related_known_options: 'options', records_options: 'options',
      age_units: 'texts', length_units: 'texts', overrides: 'overrides', added: 'added',
      social_why: 'text', social_more: 'text', records_more: 'text', default_per_origin: 'count', default_per_origin_note: 'text', default_per_holder_note: 'text',
      max_one_origin: 'count', max_one_origin_note: 'text', large_n_note: 'text' },
    words: { need: ['subject', 'subjects', 'holder', 'holders', 'place', 'places', 'sample_eg', 'pick_bias'],
      may: ['line_one', 'line_each', 'line_all', 'line', 'line_examples', 'line_q', 'line_name_q', 'line_name_eg', 'origin', 'origins', 'donor', 'same_conditions', 'lost_item', 'repeat_eg', 'falls_ill',
        'shared_say', 'leave', 'people', 'drop_word', 'age_eg', 'end_eg', 'welfare_check', 'live', 'live_done', 'alone', 'together', 'stock'] },
    /* the words that name the subject itself: what one is called, its kind or strain, where it comes from, what it
       is kept in. An added species or subject gives its own; the rest (the place, the people) are the study's. */
    subjectWords: ['subject', 'subjects', 'line_one', 'line_each', 'line_all', 'line', 'line_examples', 'line_q', 'line_name_q', 'line_name_eg', 'origin', 'origins', 'holder', 'holders', 'sample_eg', 'falls_ill'],
    features: { need: ['sexes', 'housing', 'social', 'origin', 'age', 'reuse', 'crossover', 'endpoint', 'consent', 'length'], may: ['sexes_apart', 'settle', 'donor_sex', 'mating', 'sleep_rule', 'monitors', 'holder_unit'], housing: ['always', 'choice', 'none'] },
    option: OPTION,
    measure: { need: { id: 'name', label: 'line', kind: 'kind' }, may: { unit: 'line', noun: 'line', event: 'line', sample_of: 'line', sample: 'flag', all_reach: 'flag', auto: 'flag', usual_change: 'usual' }, kinds: ['number', 'count', 'yesno', 'time', 'ask', 'score', 'category'] },
    form: { need: { id: 'name', label: 'line', usual: 'texts' }, may: { made: 'flag', vehicle: 'flag', reach: 'flag', live: 'flag', food: 'flag', replaces: 'flag', replaces_eg: 'line', usual_name: 'line', give_q: 'line', vehicle_is: 'line' } },
    override: { may: { text: 'text', text_done: 'text', options: 'labels', options_done: 'labels' } },
    added: { need: { id: 'name', name: 'line', words: 'addedwords' }, may: {} },
  };
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const clone = v => JSON.parse(JSON.stringify(v));
  /* -> { ok, errors, warnings }: errors say why the pack cannot be used; warnings name what this version does not know */
  function check(v, kind) {
    const errors = [], warnings = [];
    const err = (at, m) => { if (errors.length < 50) errors.push(at + ': ' + m); };
    const names = (o, at) => Object.keys(o).filter(k => { if (NEVER.includes(k) || !NAME.test(k)) { err(at + '.' + String(k).slice(0, 40), 'this name is not allowed'); return false; } return true; });
    const list = (x, at, each, min) => {
      if (!Array.isArray(x)) return err(at, 'a list is needed');
      if (x.length > MAX_LIST) return err(at, 'the list is longer than ' + MAX_LIST);
      if (x.length < (min || 0)) return err(at, 'the list is empty');
      x.forEach((it, i) => each(it, at + '[' + i + ']'));
    };
    const unique = (x, at) => { if (Array.isArray(x)) { const ids = x.map(o => (isObj(o) ? o.id : null)).filter(i => typeof i === 'string'); if (new Set(ids).size !== ids.length) err(at, 'two entries share one id'); } };
    const record = (o, at, shape) => {
      if (!isObj(o)) return err(at, 'an object is needed');
      const ks = names(o, at);
      for (const k of Object.keys(shape.need || {})) if (!ks.includes(k)) err(at + '.' + k, 'is missing');
      for (const k of ks) { const t = (shape.need && shape.need[k]) || (shape.may && shape.may[k]); if (t) T[t](o[k], at + '.' + k); else warnings.push(at + '.' + k + ': not known to format ' + PACK_FORMAT); }
    };
    const wordList = (o, at, need, known) => {
      if (!isObj(o)) return err(at, 'an object is needed');
      const ks = names(o, at);
      for (const k of need) if (!ks.includes(k)) err(at + '.' + k, 'is missing');
      for (const k of ks) { T.line(o[k], at + '.' + k); if (!known.includes(k)) warnings.push(at + '.' + k + ': not known to format ' + PACK_FORMAT); }
    };
    const T = {
      text: (x, at, max) => { const m = max || MAX_TEXT; if (typeof x !== 'string' || !x.trim()) err(at, 'text is needed'); else if (x.length > m) err(at, 'the text is longer than ' + m); else if (/[\u0000-\u001f\u007f]/.test(x)) err(at, 'the text has a control character'); },
      line: (x, at) => T.text(x, at, MAX_LINE),
      name: (x, at) => { if (typeof x !== 'string' || !NAME.test(x) || NEVER.includes(x)) err(at, 'a short name of letters, digits, - and _ is needed'); },
      packid: (x, at) => { if (typeof x !== 'string' || !PACK_ID.test(x) || NEVER.includes(x)) err(at, 'a short name of small letters, digits and - is needed'); },
      flag: (x, at) => { if (typeof x !== 'boolean') err(at, 'true or false is needed'); },
      count: (x, at) => { if (!Number.isInteger(x) || x < 1 || x > 1e9) err(at, 'a whole number from 1 is needed'); },
      format: (x, at) => { if (!Number.isInteger(x) || x < 1) err(at, 'a whole number from 1 is needed'); else if (x > PACK_FORMAT) err(at, 'format ' + x + ' is newer than this Tally reads (' + PACK_FORMAT + ')'); },
      kind: (x, at) => { if (!SPEC.measure.kinds.includes(x)) err(at, 'one of ' + SPEC.measure.kinds.join(', ') + ' is needed'); },
      texts: (x, at) => list(x, at, (v, a) => T.line(v, a)),
      labels: (o, at) => { if (!isObj(o)) return err(at, 'an object is needed'); for (const k of names(o, at)) T.line(o[k], at + '.' + k); },
      usual: (o, at) => record(o, at, { need: { text: 'text', source: 'text' } }),
      options: (x, at) => { list(x, at, (o, a) => record(o, a, SPEC.option)); unique(x, at); },
      measures: (x, at) => { list(x, at, (o, a) => record(o, a, SPEC.measure), 1); unique(x, at); },
      forms: (x, at) => { list(x, at, (o, a) => record(o, a, SPEC.form), 1); unique(x, at); },
      words: (o, at) => wordList(o, at, SPEC.words.need, SPEC.words.need.concat(SPEC.words.may)),
      addedwords: (o, at) => { wordList(o, at, ['subject', 'subjects'], SPEC.subjectWords); if (isObj(o)) for (const k of Object.keys(o)) if (NAME.test(k) && !NEVER.includes(k) && !SPEC.subjectWords.includes(k)) err(at + '.' + k, 'is not a word of the subject itself'); },
      features: (o, at) => {
        if (!isObj(o)) return err(at, 'an object is needed');
        const ks = names(o, at), F = SPEC.features;
        for (const k of F.need) if (!ks.includes(k)) err(at + '.' + k, 'is missing');
        for (const k of ks) {
          if (k === 'housing') { if (!F.housing.includes(o[k])) err(at + '.' + k, 'one of ' + F.housing.join(', ') + ' is needed'); } else T.flag(o[k], at + '.' + k);
          if (!F.need.includes(k) && !F.may.includes(k)) warnings.push(at + '.' + k + ': not known to format ' + PACK_FORMAT);
        }
      },
      overrides: (o, at) => { if (!isObj(o)) return err(at, 'an object is needed'); for (const k of names(o, at)) record(o[k], at + '.' + k, SPEC.override); },
      added: (x, at) => { if (Array.isArray(x) && x.length > MAX_ADDED) return err(at, 'more than ' + MAX_ADDED + ' added'); list(x, at, (o, a) => record(o, a, SPEC.added)); unique(x, at); },
    };
    try {
      if (kind === 'added') T.added(v, 'added');
      else record(v, 'pack', SPEC);
    } catch (e) { err('pack', 'could not be read'); }
    return { ok: errors.length === 0, errors, warnings };
  }
  const checked = new WeakMap();
  /* is this object a field pack of format 1 that can be used as it is? */
  function checkPack(p) {
    if (!isObj(p)) return { ok: false, errors: ['pack: an object is needed'], warnings: [] };
    if (!checked.has(p)) checked.set(p, check(p, 'pack'));
    return checked.get(p);
  }
  /* the species or subjects a user adds to a study, beside the main one of the pack: [{ id, name, words }] */
  const checkAdded = list => check(list, 'added');

  /* The neutral pack: plain words for any field (Daniel, 28 Nov 2026: with no field, "subject", "container", "place").
     It lives here, in the code, and nowhere else, so it cannot be missing: guard() puts it among the packs the question
     engine reads, and pack() gives it for any pack that is missing or broken. It is a pack of this format like any
     other (tests/field-packs.test.mjs checks it, and walks a whole study in it). */
  const NEUTRAL = {
    "format": 1,
    "version": 1,
    "id": "neutral",
    "name": "Something else",
    "field": "In plain words",
    "words": {"subject": "subject", "subjects": "subjects", "holder": "container", "holders": "containers", "place": "place", "places": "places", "sample_eg": "a small part of it", "same_conditions": "temperature, light and time of day", "pick_bias": "the most promising-looking subjects", "falls_ill": "is lost", "lost_item": "sample", "drop_word": "be lost", "live": "stay", "live_done": "stayed", "alone": "on its own", "together": "together", "line_one": "kind", "line_each": "in each kind", "line_all": "the kinds", "line_q": "Which kinds will you use?"},
    "features": {"sexes": false, "housing": "choice", "social": false, "origin": false, "age": false, "reuse": false, "crossover": true, "endpoint": false, "consent": false, "length": true},
    "measures": [{"id": "amount", "label": "An amount or a size", "noun": "amount", "kind": "number"}, {"id": "amount2", "label": "A second amount or size", "noun": "second amount", "kind": "number"}, {"id": "count", "label": "A count", "noun": "count", "kind": "count"}, {"id": "score", "label": "A score or a rating", "noun": "score", "kind": "score"}, {"id": "kind", "label": "A kind or a category", "noun": "category", "kind": "category"}, {"id": "yesno", "label": "Yes or no", "noun": "yes or no answer", "kind": "yesno"}, {"id": "time", "label": "A time until something happens", "noun": "time until it happens", "kind": "time", "event": "has the event"}],
    "given_forms": [{"id": "cond", "label": "A different treatment or condition", "usual": ["The usual treatment or condition", "Nothing at all", "Something else (type it)", "Don't know yet"]}, {"id": "added", "label": "Something added", "usual": ["The same with nothing added", "The same with something else added (type it)", "Don't know yet"]}, {"id": "shared", "label": "Something shared out within a container", "reach": true, "usual": ["The same with nothing shared out", "The same with something else shared out (type it)", "Don't know yet"]}, {"id": "process", "label": "A different method or process", "usual": ["The usual method or process", "Something else (type it)", "Don't know yet"]}],
    "length_units": ["days", "weeks", "months"],
    "line_options": [{"id": "l0", "label": "The first kind"}, {"id": "l1", "label": "The second kind"}, {"id": "l2", "label": "The third kind"}],
    "default_per_holder": 4,
    "large_n": 200,
    "large_n_note": "200 is the question engine's own value when a pack gives none; no measured source.",
    "holder_diff_options": [{"id": "none", "label": "Nothing"}, {"id": "place", "label": "Place"}, {"id": "time", "label": "Day or time"}, {"id": "person", "label": "Person who handled it"}],
    "overrides": {"o_together": {"text": "Will each {subject} be on its own, or several together in one {holder}?", "text_done": "Was each {subject} on its own, or several together in one {holder}?", "options": {"alone": "Each on its own", "together": "Several together"}}, "o_elig": {"text": "Which {subjects} can be in the study?", "options": {"healthy": "Only {subjects} that pass a check", "any": "Any {subject} can be in the study"}}, "s_lot2": {"text": "Do all the {subjects} with {given} use the same lot every week?"}, "s_lot2d": {"text": "Do all the {subjects} with {given} use the same lot every day?"}}
  };

  /* ---- The user's own word lists (job own-list, 1 Dec 2026). A pack file the user made (for example with an AI) is read, checked with
     checkPack (never trusted), kept in this browser (localStorage "tally.field.own" = { v: 1, packs: { id: pack } }, an internal name that
     never changes) and put among the built packs and, as a study under "My word lists", into the field tree, so it is chosen like any word
     list. A pack that clashes with the id of a built pack or a tree name is refused: a built list is never replaced. Nothing here reads
     more than OWN_MAX_BYTES or keeps more than MAX_OWN lists. ---- */
  const OWN_KEY = 'tally.field.own', OWN_DOMAIN = 'own', OWN_PANEL = 'own-lists', OWN_MAX_BYTES = 262144, MAX_OWN = 12;
  const ownIds = new Set();
  function ownRead() {
    let o = null; try { o = JSON.parse(root.localStorage.getItem(OWN_KEY) || 'null'); } catch { o = null; }
    const out = {};
    if (isObj(o) && o.v === 1 && isObj(o.packs)) for (const k of Object.keys(o.packs)) {
      if (Object.keys(out).length >= MAX_OWN) break;
      const p = o.packs[k];
      if (!NEVER.includes(k) && PACK_ID.test(k) && isObj(p) && p.id === k && checkPack(p).ok) out[k] = p;
    }
    return out;
  }
  function ownWrite(packs) { try { root.localStorage.setItem(OWN_KEY, JSON.stringify({ v: 1, packs })); return true; } catch { return false; } }
  /* put the kept lists among the packs and the field tree (and take away the ones that are no longer kept); a built pack or a tree name of the same id wins */
  function syncOwn() {
    const T = root.OSCAIL_FIELD_TREE;
    if (!isObj(root.TRIAL_PACKS)) root.TRIAL_PACKS = {};
    for (const id of ownIds) delete root.TRIAL_PACKS[id];
    ownIds.clear();
    if (isObj(T) && Array.isArray(T.domains)) T.domains = T.domains.filter(d => !(d && d.id === OWN_DOMAIN));
    index = null;
    const kept = ownRead(), studies = [];
    for (const id of Object.keys(kept)) {
      if (id === OWN_DOMAIN || id === OWN_PANEL || id === NEUTRAL_ID || has(root.TRIAL_PACKS, id) || tree().has(id)) continue;
      root.TRIAL_PACKS[id] = clone(kept[id]); ownIds.add(id); studies.push({ id, name: kept[id].name });
    }
    if (studies.length && isObj(T) && Array.isArray(T.domains)) T.domains.push({ id: OWN_DOMAIN, name: 'My word lists', panels: [{ id: OWN_PANEL, name: 'From my files', studies }] });
    index = null;
    return studies.length;
  }
  /* a file's text -> { ok: true, id, name } once kept, else { ok: false, why } (one plain sentence) */
  function ownAdd(text) {
    let p = null;
    if (typeof text !== 'string' || text.length > OWN_MAX_BYTES) return { ok: false, why: tr('This file is too big to be a word list.') };
    try { p = JSON.parse(text); } catch { return { ok: false, why: tr('This file is not a word list: it could not be read as JSON.') }; }
    const c = checkPack(p);
    if (!c.ok) return { ok: false, why: tr('This file is not a word list Tally can use: {why}.', { why: String(c.errors[0]).slice(0, 120) }) };
    const id = p.id, kept = ownRead();
    syncOwn();
    if (id === OWN_DOMAIN || id === OWN_PANEL || id === NEUTRAL_ID || (has(root.TRIAL_PACKS, id) && !ownIds.has(id)) || (tree().has(id) && !ownIds.has(id))) return { ok: false, why: tr('A built-in word list already has the id "{id}". Change the id in the file and load it again.', { id }) };
    if (!has(kept, id) && Object.keys(kept).length >= MAX_OWN) return { ok: false, why: tr('Only {n} word lists of your own can be kept. Remove one first.', { n: MAX_OWN }) };
    kept[id] = clone(p);
    if (!ownWrite(kept)) return { ok: false, why: tr('This browser could not keep the word list.') };
    syncOwn();
    return { ok: true, id, name: p.name };
  }
  /* remove one of the user's own lists; a tick that named it is dropped, and a sheet that used it falls back to the plain words (pack()) */
  function ownRemove(id) {
    const kept = ownRead(); if (!has(kept, id)) return false;
    delete kept[id]; ownWrite(kept); syncOwn();
    const o = read(), f = clean(o.fields);
    if (f.length !== o.fields.length) write({ fields: f, skipped: o.skipped });
    return true;
  }

  let guarded = { dropped: {}, neutral: 'pack' };
  /* Before the question engine reads the packs (qflow.js calls this first): every pack that is not a sound pack of
     this format, or is not filed under its own id, is taken out, and the neutral pack is put in if it is not there.
     -> { dropped: { id: [why] }, neutral: 'pack' | 'built in' } */
  function guard() {
    syncOwn();
    const K = isObj(root.TRIAL_PACKS) ? root.TRIAL_PACKS : {}, keep = {}, dropped = {};
    for (const k of Object.keys(K)) {
      if (NEVER.includes(k)) { dropped[k] = ['pack: this name is not allowed']; continue; }
      const c = checkPack(K[k]);
      if (c.ok && K[k].id === k) keep[k] = K[k]; else dropped[k] = c.ok ? ['pack.id: is not the id the pack is filed under'] : c.errors;
    }
    const own = has(keep, NEUTRAL_ID); if (!own) keep[NEUTRAL_ID] = clone(NEUTRAL);
    root.TRIAL_PACKS = keep;
    guarded = { dropped, neutral: own ? 'pack' : 'built in' };
    return guarded;
  }
  /* the pack to use for `id`: that pack when this build has it and it is sound; else the neutral pack. Never throws,
     never returns nothing. */
  function pack(id) {
    const K = packsKnown();
    for (const k of [id, NEUTRAL_ID]) if (typeof k === 'string' && !NEVER.includes(k) && has(K, k) && checkPack(K[k]).ok && K[k].id === k) return K[k];
    return clone(NEUTRAL);
  }
  /* The words of one subject of a study. With no second argument: the main subject, the pack's own words. With the id
     of an added species or subject (from the pack's `added`, or the list the user made, passed as `more`): the study's
     words, with the words of the subject itself replaced by the added one's own, and by the neutral ones where it
     gives none ("container", never the main subject's "cage"). An unknown id gives the main words. */
  function wordsFor(id, addedId, more) {
    const p = pack(id), main = Object.assign({}, p.words);
    if (addedId === undefined || addedId === null) return main;
    const extra = Array.isArray(more) && checkAdded(more).ok ? more : [];
    const a = (p.added || []).concat(extra).find(x => x.id === addedId);
    if (!a) return main;
    for (const k of SPEC.subjectWords) { delete main[k]; if (has(NEUTRAL.words, k)) main[k] = NEUTRAL.words[k]; }
    return Object.assign(main, a.words);
  }
  /* What a project should keep, so its plan and report can always be read in the words they were written in: the pack
     its questions use, with the pack's version and the words themselves. `pid`: a project id, else the open project.
     -> null while no pack is set (no question has been worded yet), else
        { format, pack, version, asked, words, added }; `asked` is the pack the sheet named when that pack was missing
        or broken and the neutral words were used instead, else null. */
  function used(pid) {
    const P = root.TallyProjects, id = typeof pid === 'string' && pid ? pid : (P && P.currentId && P.project() ? P.currentId() : null);
    if (!id) return null;
    let o = null; try { o = JSON.parse(root.localStorage.getItem('tally.questions.v1.p.' + id) || 'null'); } catch { o = null; }
    const asked = isObj(o) ? (typeof o.packAsked === 'string' && o.pack === NEUTRAL_ID ? o.packAsked : typeof o.pack === 'string' ? o.pack : null) : null;
    if (!asked) return null;
    const p = pack(asked);
    return { format: PACK_FORMAT, pack: p.id, version: p.version, asked: p.id === asked ? null : asked.slice(0, 40), words: clone(p.words), added: clone(p.added || []) };
  }
  root.TallyField = { GROUPS, LEGACY, need, ask, chosen, choose, skip, packs, packOf, first, fields, setFields, entry, names, label, living, apply, setSheet,
    sheetPack: () => projectPack() || first() || null,   /* the open sheet's word list, else the first study's (labels.js: the example of "One is called") */ _reset: () => { mem = null; },
    /* the field pack format (above) */
    own: () => Object.values(ownRead()).map(p => ({ id: p.id, name: p.name })), ownAdd, ownRemove, OWN_KEY, OWN_MAX_BYTES, MAX_OWN,
    PACK_FORMAT, NEUTRAL_ID, PACK_SPEC: SPEC, neutral: () => clone(NEUTRAL), checkPack, checkAdded, guard, guarded: () => guarded, pack, wordsFor, used };

})(typeof globalThis !== 'undefined' ? globalThis : this);
