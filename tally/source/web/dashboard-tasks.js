/* Tally dashboard: the Today box's tasks (Dashboard Style 19, option B; Daniel, 5 Dec 2026;
   tally/docs/jobs/today-box-2026-12-05/BRIEF.md). Plain code with no page in it, so tests can run it.
   Every task comes from what a project already keeps: each experiment's one status and next step (dashboard.js
   statusOf, nextOf) and whether its plan is sealed. No stored field holds a time or a date for a step (project.js),
   so no task has one: every task is "Any time", Next days stays empty, and no "Now" row is drawn. A time or date is
   never made up here.
   The ticks and the two choices (Today or Next days, Show done) are kept per person under one new name, localStorage
   "tally.today" (internal, never renamed), checked field by field on every read; anything damaged is dropped.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const KEY = 'tally.today';
  const MOST = 500, KEY_MOST = 160;
  const isRec = v => !!v && typeof v === 'object' && !Array.isArray(v);

  /* ---- the kept choices: { v: 1, view: 'today' | 'next', showDone, done: { taskKey: 1 } } ---- */
  function cleanSettings(s) {
    const o = isRec(s) && s.v === 1 ? s : {}, done = {};
    if (isRec(o.done)) for (const k of Object.keys(o.done).slice(0, MOST)) if (k.length <= KEY_MOST && o.done[k] === 1) done[k] = 1;
    return { v: 1, view: o.view === 'next' ? 'next' : 'today', showDone: o.showDone === true, done };
  }
  let settings = null;
  function load() {
    if (settings) return settings;
    let s = null; try { s = JSON.parse(root.localStorage.getItem(KEY) || 'null'); } catch { s = null; }
    return (settings = cleanSettings(s));
  }
  function save() { try { root.localStorage.setItem(KEY, JSON.stringify(load())); } catch { /* lasts this visit */ } }
  /* another tab stored its choices: taken in, into the same record (job two-tabs) */
  if (root.addEventListener) root.addEventListener('storage', e => { if (settings && (e.key === KEY || e.key === null)) { let s = null; try { s = JSON.parse(root.localStorage.getItem(KEY) || 'null'); } catch { s = null; } Object.assign(settings, cleanSettings(s)); } });

  /* ---- the tasks ----
     draft      -> Finish plan   (opens the plan, as the card line does)
     collecting -> Add data      (opens the datasheet, as the card line does)
     ready      -> Run analysis  (opens the Result, as the project page's Run analysis link does); flagged: its data are in
     result     -> Analysed      (a done row, shown only with Show done)
     Attention: a ready experiment whose plan is finished but not stamped -> Stamp design (opens the plan). The stamp
     stays the person's choice (Daniel, 2 Dec 2026): ticking the row puts it away. */
  const VERB = { draft: 'finish', collecting: 'collect', ready: 'run', result: 'analysed' };
  const PAGE = { finish: 'plan', collect: 'data', run: 'result', analysed: 'result', stamp: 'plan' };
  /* the chip: the first letters of the project's first two words (the full name is the chip's title and spoken name) */
  function initials(name) {
    const w = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
  }
  /* projects: in the order they are shown; M: the dashboard model (experiments, statusOf); opts.planReady(answers): true
     when the plan's analysis is chosen; opts.done: the ticks. -> { today, next, attention, done } */
  function tasksOf(projects, M, opts) {
    const o = opts || {}, ticks = isRec(o.done) ? o.done : {}, ready = typeof o.planReady === 'function' ? o.planReady : () => false;
    const today = [], attention = [], done = [];
    for (const p of Array.isArray(projects) ? projects : []) {
      if (!isRec(p)) continue;
      for (const e of M.experiments(p)) {
        const k = M.statusOf(e), base = { project: p.id, projectName: p.name, chip: initials(p.name), exp: e.id, title: e.title, time: null, date: null };
        const make = verb => Object.assign({ key: e.id + '|' + verb, verb, page: PAGE[verb], flag: verb === 'run' }, base);
        const t = make(VERB[k]);
        if (k === 'result' || ticks[t.key] === 1) done.push(Object.assign(t, { done: true })); else today.push(Object.assign(t, { done: false }));
        let planDone = false; try { planDone = !!(isRec(e.plan) && isRec(e.plan.answers) && ready(e.plan.answers)); } catch { planDone = false; }
        if (k === 'ready' && !(isRec(e.plan) && e.plan.sealed) && planDone) {
          const a = make('stamp'); a.flag = false;
          if (ticks[a.key] === 1) done.push(Object.assign(a, { done: true })); else attention.push(Object.assign(a, { done: false }));
        }
      }
    }
    /* flagged first; otherwise the projects' own order */
    today.sort((a, b) => b.flag - a.flag);
    return { today, next: [], attention, done };
  }
  /* the ticks that still name a task; the others are dropped when saved, so the kept list stays small */
  function prune(s, all) {
    const live = new Set(all.map(t => t.key)), done = {};
    for (const k of Object.keys(s.done)) if (live.has(k)) done[k] = 1;
    s.done = done; return s;
  }

  root.TallyTasks = { KEY, cleanSettings, load, save, tasksOf, prune, initials, PAGE, _reset: () => { settings = null; } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
