/* Tally dashboard (Oscail Office), design key dashboard-true (D-1 all projects, D-1r rows, D-1t a day's list, D-1d
   drag, D-1z resize; tally/docs/mockups/dashboard-true-2026-11-29/). Released to build 1 Dec 2026.
   Cards or Rows of every project, grouped by folder; a pin on every project; one fixed timeline lane; a Show menu;
   sizes S, M, L; Ctrl + drag or Move up / Move down to reorder. What each person chose here (view, shown columns, pins,
   sizes, colours, order, archive, last page open) is kept per person under the new name localStorage "tally.dashboard"
   (checked field by field on every read); the projects themselves stay in project.js.
   The model (status words, order, timeline, preferences) is plain code with no page in it, so tests can run it.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const KEY = 'tally.dashboard';
  const COLOURS = ['#009E73', '#0072B2', '#D55E00', '#CC79A7', '#E69F00', '#56B4E9'];
  const SHOWS = ['status', 'next', 'result', 'figure', 'changed'];
  const SIZES = ['S', 'M', 'L'], LINES = { S: 1, M: 3, L: 99 };
  const DAY = 86400000, PAST = 28, FUTURE = 21;
  const isRec = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const ids = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.length <= 64).slice(0, 1000) : []);

  /* ---- preferences: every field checked on read; damaged ones are dropped, never trusted ---- */
  function cleanPrefs(s) {
    const o = isRec(s) && s.v === 1 ? s : {};
    const show = {}; for (const k of SHOWS) show[k] = isRec(o.show) && typeof o.show[k] === 'boolean' ? o.show[k] : ['status', 'next', 'changed'].includes(k);
    const size = {}, colour = {}, markers = {};
    if (isRec(o.size)) for (const [k, v] of Object.entries(o.size)) if (k.length <= 64 && SIZES.includes(v)) size[k] = v;
    if (isRec(o.colour)) for (const [k, v] of Object.entries(o.colour)) if (k.length <= 64 && Number.isInteger(v) && v >= 0 && v < COLOURS.length) colour[k] = v;
    if (isRec(o.markers)) for (const [k, v] of Object.entries(o.markers)) if (k.length <= 64 && isRec(v) && Number.isInteger(v.shape) && v.shape >= 0 && v.shape < 12 && Number.isInteger(v.colour) && v.colour >= 0 && v.colour < 12) markers[k] = { shape: v.shape, colour: v.colour };
    const last = isRec(o.last) && typeof o.last.id === 'string' && o.last.id.length <= 64 && typeof o.last.page === 'string' && o.last.page.length <= 16 ? { id: o.last.id, page: o.last.page } : null;
    const name = typeof o.name === 'string' ? o.name.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 80) : '';
    return { v: 1, name, asked: o.asked === true || !!name, dtest: o.dtest === true, view: o.view === 'rows' ? 'rows' : 'cards', show, pins: ids(o.pins), arch: ids(o.arch), order: ids(o.order), size, colour, markers, last };
  }
  let prefs = null;
  function load() {
    if (prefs) return prefs;
    let s = null; try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { s = null; }
    return (prefs = cleanPrefs(s));
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(load())); } catch { /* lasts this visit */ } }
  /* another tab stored its choices: taken in, into the same record, so this tab's next save does not write back its old copy (job two-tabs) */
  if (root.addEventListener) root.addEventListener('storage', e => { if (prefs && (e.key === KEY || e.key === null)) { let s = null; try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { s = null; } Object.assign(prefs, cleanPrefs(s)); } });

  /* ---- experiments and their one status ---- */
  /* a project holds its first experiment in its own fields and the others in `others` (project.js) */
  const experiments = p => [{ id: p.experiment || p.id + ':1', title: p.title || p.name, plan: p.plan, sheet: p.sheet, result: p.result, runs: p.runs, example: p.example },
    ...(Array.isArray(p.others) ? p.others.filter(isRec).map((e, i) => Object.assign({ id: e.id || p.id + ':' + (i + 2), title: e.title || p.name }, e)) : [])];
  /* four statuses and no more: draft, collecting, ready, result (E21). "Collecting" carries no day count: no start day or length is stored. */
  function statusOf(e) {
    if (e.result || (Array.isArray(e.runs) && e.runs.length)) return 'result';
    if (e.sheet && e.sheet.complete) return 'ready';
    if ((e.plan && e.plan.sealed) || e.sheet || e.example) return 'collecting';
    return 'draft';
  }
  /* the Next column: the one step that follows; the whole row stays the link */
  const nextOf = k => (k === 'draft' ? 'finish' : k === 'ready' ? 'run' : null);
  const changedOf = p => (Number.isFinite(p.at) ? p.at : 0);

  /* ---- order inside a folder: pinned first, then the person's own order, then last changed ---- */
  function ordered(list, pr) {
    const pin = id => pr.pins.includes(id), pos = id => pr.order.indexOf(id);
    return list.slice().sort((a, b) => (pin(b.id) - pin(a.id)) || ((pos(a.id) < 0 ? 1e9 : pos(a.id)) - (pos(b.id) < 0 ? 1e9 : pos(b.id))) || (changedOf(b) - changedOf(a)));
  }
  /* moves a project one place inside its group (-1 up, +1 down, or before another project); the whole group order is written once, so it holds */
  function move(group, id, by, pr) {
    const l = group.map(p => p.id), i = l.indexOf(id), j = i + by;
    if (i < 0 || j < 0 || j >= l.length) return false;
    l.splice(i, 1); l.splice(j, 0, id);
    pr.order = pr.order.filter(x => !l.includes(x)).concat(l); return true;
  }
  function moveBefore(group, id, target, pr) {
    const l = group.map(p => p.id).filter(x => x !== id), t = l.indexOf(target);
    if (t < 0 || id === target) return false;
    l.splice(t, 0, id); pr.order = pr.order.filter(x => !l.includes(x)).concat(l); return true;
  }

  /* ---- the timeline: one fixed lane, a dot per project on the day it changed or ran, at most two then "+n" ---- */
  const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  function timeline(projects, now, colourOf) {
    const today = startOfDay(now), days = [];
    for (let i = -PAST; i <= FUTURE; i++) days.push({ t: today + i * DAY, i, dots: [], monday: new Date(today + i * DAY).getDay() === 1, today: i === 0 });
    const put = (p, at) => { if (!Number.isFinite(at)) return; const i = Math.round((startOfDay(at) - today) / DAY); const d = days[i + PAST]; if (d && !d.dots.some(x => x.id === p.id)) d.dots.push({ id: p.id, name: p.name, colour: colourOf(p) }); };
    for (const p of projects) { put(p, p.at); for (const r of Array.isArray(p.runs) ? p.runs : []) put(p, Date.parse(r.at)); }
    for (const d of days) { d.shown = d.dots.slice(0, 2); d.more = Math.max(0, d.dots.length - 2); }
    return days;
  }

  /* ---- words: relative date of a change ---- */
  function when(at, now, tr, locale) {
    const d = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
    if (d <= 0) return tr('Today'); if (d === 1) return tr('Yesterday');
    return new Date(at).toLocaleDateString(locale || 'en-GB', { day: 'numeric', month: 'short' });
  }

  /* ---- experiment markers (Daniel, 1 Dec 2026): E1, E2... in a shape and colour the person can change; the same mark follows the experiment ---- */
  const SHAPES = ['<rect x="3.5" y="3.5" width="17" height="17" rx="4"/>', '<circle cx="12" cy="12" r="9"/>', '<path d="M12 3.2L21.5 20H2.5z" stroke-linejoin="round"/>', '<path d="M12 2.5L21.5 12 12 21.5 2.5 12z" stroke-linejoin="round"/>', '<path d="M7.5 3.5h9l5 8.5-5 8.5h-9l-5-8.5z" stroke-linejoin="round"/>', '<path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.7L12 17.4 6.1 20.8l1.3-6.7L2.5 9.5l6.6-.8z" stroke-linejoin="round"/>'];
  const markerOf = (id, pr) => (pr && pr.markers[id]) || { shape: 0, colour: 1 };
  function markerSvg(code, m) {
    const c = COLOURS[m.colour % COLOURS.length], d = SHAPES[m.shape % SHAPES.length].replace('/>', ` fill="${c}" fill-opacity=".22" stroke="${c}" stroke-width="1.6"/>`);
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${d}<text x="12" y="15.6" text-anchor="middle" font-size="9" font-weight="700" fill="currentColor" stroke="none">${String(code).replace(/[^A-Za-z0-9]/g, '')}</text></svg>`;
  }
  /* what was saved that is not the most appropriate: a test run that is not Tally's choice (result.js stores tallysChoice with the result only then).
     Figures and graphs: the project record keeps no saved figure yet and no rule names a more appropriate graph, so none is flagged until they exist.
     Daniel, 1 Dec 2026: a red exclamation mark on the dashboard with a hover note, and nothing red anywhere else; whether to report is the user's choice. */
  const flagsOf = e => (e && e.result && typeof e.result === 'object' && e.result.tallysChoice ? ['test'] : []);
  /* the effect of the last result as the Result page's engine gave it (one comparison: its estimate and 95% CI); several comparisons give their count; nothing is made up.
     A mean difference carries its unit; a ratio (log tests) is written x r; any other test's estimate has no unit here. null when the stored result holds no effect. */
  const MEAN_DIFF = ['welch', 'student', 'pairedt', 'onesample', 'anova', 'welchanova'];
  function effectOf(e) {
    const R = e && e.result, pr = R && R.primary && R.primary.result, ef = pr && pr.effect;
    if (!ef || typeof ef !== 'object') return null;
    if (Array.isArray(ef.pairs) && ef.pairs.length > 1) return { n: ef.pairs.length };
    const one = Array.isArray(ef.pairs) && ef.pairs.length === 1 ? ef.pairs[0] : ef;
    const num = v => typeof v === 'number' && Number.isFinite(v), ci = one.ci;
    if (!num(one.estimate) || !Array.isArray(ci) || ci.length !== 2 || !ci.every(num)) return null;
    const T = String(R.primary.test || ''), log = /^log(?!rank|isticgrowth)/.test(T), D = (R.data && R.data.decimals) || 2, d = log ? 2 : Math.min(3, Math.max(1, D));
    const u = R.data && typeof R.data.unitShort === 'string' ? R.data.unitShort : '', neg = x => (x < 0 ? '\u2212' : '') + Math.abs(x).toFixed(d);
    const unit = MEAN_DIFF.includes(T) && u ? (u === '%' ? '%' : ' ' + u) : '';
    const lead = log ? '\u00d7 ' + one.estimate.toFixed(d) : (one.estimate > 0 ? '+' : one.estimate < 0 ? '\u2212' : '') + Math.abs(one.estimate).toFixed(d) + unit;
    const lo = log ? ci[0].toFixed(d) : neg(ci[0]), hi = log ? ci[1].toFixed(d) : neg(ci[1]);
    return { est: lead, ci: [lo, hi], method: typeof one.method === 'string' ? one.method.slice(0, 120) : '' };
  }
  const model = { effectOf, flagsOf, markerOf, SHAPES, cleanPrefs, experiments, statusOf, nextOf, ordered, move, moveBefore, timeline, when, COLOURS, SIZES, LINES, SHOWS };

  /* ================= the screen ================= */
  function render(host, ctx) {
    const { el } = root.UI, { tr } = root.TALLY_T, I = root.TallyIcons, P = root.TallyProjects, A = ctx.A;
    const ic = (n, cls) => el('span', { class: 'i' + (cls ? ' ' + cls : ''), svg: I.svg(n) });
    const pr = load(), s = P.load(), now = Date.now(), again = ctx.again;
    const colourOf = p => COLOURS[(pr.colour[p.id] !== undefined ? pr.colour[p.id] : Math.max(0, s.projects.indexOf(p))) % COLOURS.length];
    const STATUS = { draft: tr('Plan draft'), collecting: tr('Collecting'), ready: tr('Ready to analyse'), result: tr('Result') };
    const NEXT = { finish: tr('Finish plan'), run: tr('Run analysis') };
    const visible = s.projects.filter(p => ctx.hit(p));
    const live = visible.filter(p => !pr.arch.includes(p.id)), gone = visible.filter(p => pr.arch.includes(p.id));
    const go = p => { ui.proj = p.id; ui.day = null; again(); };
    const open = (p, page) => { pr.last = { id: p.id, page: page || 'plan' }; save(); ctx.openProject(p.id, page); };
    const menuFor = (p, group) => e => {
      e.stopPropagation();
      const folders = s.folders.map(f => [f.name, () => { p.folder = f.id; P.save(); again(); }]);
      const items = [
        [pr.pins.includes(p.id) ? tr('Unpin') : tr('Pin'), () => { pr.pins = pr.pins.includes(p.id) ? pr.pins.filter(x => x !== p.id) : pr.pins.concat(p.id); save(); again(); }],
        [tr('Move up'), () => { if (move(group, p.id, -1, pr)) { save(); again(); } }],
        [tr('Move down'), () => { if (move(group, p.id, 1, pr)) { save(); again(); } }],
        ...SIZES.map(z => [tr('Size') + ' ' + z, () => { pr.size[p.id] = z; save(); again(); }]),
        [tr('Move to folder'), () => A.menu(e.clientX, e.clientY, [[tr('No folder'), () => { p.folder = null; P.save(); again(); }], ...folders])],
        [tr('Colour'), () => A.menu(e.clientX, e.clientY, colourNames(tr).map((n, i) => [n, () => { pr.colour[p.id] = i; save(); again(); }]))],
        [tr('Rename'), () => { ui.renaming = p.id; again(); }],
        [pr.arch.includes(p.id) ? tr('Unarchive') : tr('Archive'), () => { pr.arch = pr.arch.includes(p.id) ? pr.arch.filter(x => x !== p.id) : pr.arch.concat(p.id); save(); again(); }],
      ];
      A.menu(e.clientX, e.clientY, items);
    };
    const moreBtn = (p, group) => el('button', { type: 'button', class: 'more', 'aria-label': tr('More for {name}', { name: p.name }), onclick: menuFor(p, group) }, ic('dots'));
    const titleOf = (p, tag) => {
      if (ui.renaming === p.id) {
        const inp = el('input', { class: 'nmi', value: p.name, maxlength: '120', 'aria-label': tr('New name of the project') });
        const done = ok => { const v = String(inp.value || '').replace(/[؜‎‏‪-‮⁦-⁩]/g, '').trim().slice(0, 120); ui.renaming = null; if (ok && v) { p.name = v; P.save(); } again(); };
        inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); });
        setTimeout(() => inp.focus());
        return inp;
      }
      return el(tag || 'a', { class: 'pn', href: '#', onclick: ev => { ev.preventDefault(); go(p); } }, el('b', { text: p.name }));
    };

    /* the timeline lane */
    const cur = ui.proj && s.projects.find(p => p.id === ui.proj) || null; if (!cur) ui.proj = null;
    const days = timeline(cur ? [cur] : live, now, colourOf);
    const lane = el('div', { class: 'tl', role: 'group', 'aria-label': tr('Timeline') });
    for (const d of days) {
      const label = new Date(d.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      const c = el('div', { class: 'td' + (d.i < 0 ? ' past' : '') + (d.today ? ' today' : '') + (d.monday ? ' mon' : '') + (d.monday && Math.abs(d.i) < 3 ? ' near' : '') });
      const dots = d.dots.length ? el('button', { type: 'button', class: 'dots', 'data-day': String(d.i), 'aria-label': (d.today ? tr('Today') : label) + ': ' + d.dots.map(x => x.name).join(', '), 'aria-expanded': String(ui.day === d.i),
        onclick: () => { ui.day = ui.day === d.i ? null : d.i; again(); } }, d.shown.map(x => el('i', { style: '--c:' + x.colour })), d.more ? el('em', { text: '+' + d.more }) : null) : el('span', { class: 'dots' });
      c.append(dots, el('span', { class: 'tk' }));
      if (d.monday || d.today) c.append(el('span', { class: 'dl', text: d.today ? tr('Today') : label }));
      lane.append(c);
    }
    const dayList = ui.day !== null && days[ui.day + PAST] && days[ui.day + PAST].dots.length ? el('div', { class: 'daylist', role: 'region', 'aria-label': tr('Changed this day') },
      days[ui.day + PAST].dots.map(x => { const p = s.projects.find(q => q.id === x.id); return el('button', { type: 'button', class: 'dl1', onclick: () => p && go(p) }, el('span', { class: 'dotc', style: '--c:' + x.colour }), el('b', { text: x.name })); })) : null;

    /* the toolbar */
    const last = pr.last && s.projects.find(p => p.id === pr.last.id);
    const cont = last ? el('button', { type: 'button', class: 'cont', onclick: () => open(last, pr.last.page) }, el('span', { class: 'ck', text: tr('Continue') }), el('span', { class: 'dotc', style: '--c:' + colourOf(last) }), el('b', { text: last.name }), ic('chevr')) : el('span');
    const seg = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': tr('View') },
      el('button', { type: 'button', role: 'radio', 'aria-checked': String(pr.view === 'cards'), onclick: () => { pr.view = 'cards'; save(); again(); } }, ic('grid'), tr('Cards')),
      el('button', { type: 'button', role: 'radio', 'aria-checked': String(pr.view === 'rows'), onclick: () => { pr.view = 'rows'; save(); again(); } }, ic('rows'), tr('Rows')));
    const LABEL = { status: tr('Status'), next: tr('Next'), result: tr('Newest result'), figure: tr('Figure'), changed: tr('Last changed') };
    const showPop = ui.show ? el('div', { class: 'showpop', role: 'menu' }, SHOWS.map(k => el('button', { type: 'button', role: 'menuitemcheckbox', 'aria-checked': String(pr.show[k]), onclick: () => { pr.show[k] = !pr.show[k]; save(); again(); } },
      el('span', { class: 'cbx' + (pr.show[k] ? ' on' : '') }, pr.show[k] ? ic('tick') : null), LABEL[k]))) : null;
    const showBtn = el('div', { class: 'showw' }, el('button', { type: 'button', class: 'showb' + (ui.show ? ' on' : ''), 'aria-expanded': String(!!ui.show), onclick: () => { ui.show = !ui.show; again(); } }, ic('eye'), tr('Show'), ic('chevd')), showPop);
    /* the two ways in, unmistakable (Daniel, 8 Dec 2026): New Analysis (a blank datasheet) and Experimental Design (a new study in Plan) */
    const ways = ctx.ways.map(([k, name, fn]) => el('button', { type: 'button', class: 'dway' + (k === 'stats' ? ' primary' : ''), 'data-way': k, onclick: fn }, ic(k === 'stats' ? 'grid' : 'doc'), el('b', { text: name })));
    const dhead = el('div', { class: 'dhead' }, el('h1', { text: tr('Projects') }), el('div', { class: 'dways' }, ...ways.reverse()));
    const tools = s.projects.length ? el('div', { class: 'tools' }, cont, el('div', { class: 'tr2' }, seg, showBtn)) : null;

    /* a project's newest result: the last run's test and its p (no figure thumbnails here: step 2) */
    const newest = p => { const r = Array.isArray(p.runs) && p.runs.length ? p.runs[p.runs.length - 1] : null; return r ? r.test + (r.p !== null && r.p !== undefined ? ', p = ' + (r.p < 0.001 ? '< 0.001' : r.p.toFixed(3)) : '') : ''; };
    const drag = (el0, p, group) => {
      el0.draggable = true;
      el0.addEventListener('dragstart', ev => { if (!ev.ctrlKey) { ev.preventDefault(); return; } ui.drag = p.id; ev.dataTransfer.effectAllowed = 'move'; try { ev.dataTransfer.setData('text/plain', p.id); } catch { /* no data */ } el0.classList.add('dragging'); });
      el0.addEventListener('dragend', () => { ui.drag = null; el0.classList.remove('dragging'); });
      el0.addEventListener('dragover', ev => { if (ui.drag && ui.drag !== p.id && group.some(x => x.id === ui.drag)) { ev.preventDefault(); el0.classList.add('drop'); } });
      el0.addEventListener('dragleave', () => el0.classList.remove('drop'));
      el0.addEventListener('drop', ev => { ev.preventDefault(); el0.classList.remove('drop'); if (ui.drag && moveBefore(group, ui.drag, p.id, pr)) { save(); again(); } });
    };
    const card = (p, group) => {
      const size = pr.size[p.id] || 'M', ex = experiments(p), shown = ex.slice(0, LINES[size]), pinned = pr.pins.includes(p.id);
      const c = el('article', { class: 'pcard size-' + size, 'data-project': p.id, style: '--c:' + colourOf(p) },
        el('header', {}, el('span', { class: 'dotc', style: '--c:' + colourOf(p) }), titleOf(p), pinned ? ic('pin', 'pin') : null, pr.show.changed ? el('span', { class: 'chg', text: when(p.at, now, tr) }) : null, moreBtn(p, group)),
        el('div', { class: 'ers' }, ex.length ? shown.map(e => {
          const k = statusOf(e), nx = nextOf(k);
          return el('a', { class: 'er', href: '#', onclick: ev => { ev.preventDefault(); open(p, k === 'draft' ? 'plan' : k === 'result' ? 'result' : 'data'); } },
            el('span', { class: 'en' }, el('span', { class: 'tt', text: e.title }), ...flagsOf(e).map(bang)),
            pr.show.status ? el('span', { class: 'st ' + k, text: STATUS[k] }) : null,
            pr.show.next && nx ? el('span', { class: 'nx', text: NEXT[nx] }) : null);
        }) : el('button', { type: 'button', class: 'er', text: tr('New experiment'), onclick: () => open(p) }),
        ex.length > shown.length ? el('a', { class: 'er more1', href: '#', onclick: ev => { ev.preventDefault(); open(p); }, text: tr('+{n} more', { n: ex.length - shown.length }) }) : null));
      drag(c, p, group); return c;
    };
    const rowsTable = secs => {
      const cols = ['project', 'experiment'].concat(['status', 'next', 'result', 'changed'].filter(k => pr.show[k]));
      const th = { project: tr('Project'), experiment: tr('Experiment'), status: tr('Status'), next: tr('Next'), result: tr('Newest result'), changed: tr('Last changed') };
      const t = el('div', { class: 'rtable', role: 'table', style: '--n:' + cols.length }, el('div', { class: 'rhd', role: 'row' }, cols.map(k => el('span', { role: 'columnheader', class: 'c-' + k, text: th[k] }))));
      for (const sec of secs) {
      if (sec.name) t.append(el('div', { class: 'rfold', role: 'row' }, el('span', { role: 'cell', class: 'rfn' }, sec.icon ? ic('folder') : null, sec.name)));
      const list = sec.list, group = list;
      for (const p of list) {
        const ex = experiments(p);
        (ex.length ? ex : [null]).forEach((e, i) => {
          const k = e ? statusOf(e) : null, nx = k ? nextOf(k) : null;
          const r = el('div', { class: 'rr' + (i ? '' : ' first'), role: 'row', 'data-project': p.id }, cols.map(c => {
            if (c === 'project') return el('span', { class: 'rp', role: 'cell' }, i ? null : [el('span', { class: 'dotc', style: '--c:' + colourOf(p) }), titleOf(p, 'a'), pr.pins.includes(p.id) ? ic('pin', 'pin') : null, moreBtn(p, group)]);
            if (c === 'experiment') return el('a', { role: 'cell', class: 'c-experiment', href: '#', onclick: ev => { ev.preventDefault(); open(p, k === 'draft' || !k ? 'plan' : k === 'result' ? 'result' : 'data'); } }, e ? e.title : tr('New experiment'), ...flagsOf(e).map(bang));
            if (c === 'status') return el('span', { role: 'cell', class: 'st c-status ' + (k || ''), text: k ? STATUS[k] : '' });
            if (c === 'next') return el('span', { role: 'cell', class: 'nx c-next', text: nx ? NEXT[nx] : '' });
            if (c === 'result') return el('span', { role: 'cell', class: 'c-result', text: i ? '' : newest(p) });
            return el('span', { role: 'cell', class: 'chg c-changed', text: i ? '' : when(p.at, now, tr) });
          }));
          if (!i) drag(r, p, group);
          t.append(r);
        });
      }
      }
      return t;
    };
    /* the checklist rows of a project, made once per plan and sheet (the engine runs again only when they change) */
    const arriveRows = p => {
      const key = p.id + '\u0000' + (p.sheet && p.sheet.csv || '') + '\u0000' + JSON.stringify(p.plan || {}) + '\u0000' + JSON.stringify(p.runs || []);
      if (!arriveCache[p.id] || arriveCache[p.id].key !== key) arriveCache[p.id] = { key, rows: root.TallyArriveExport.rowsFor(p) };
      return arriveCache[p.id].rows;
    };
    /* D-2: one project, its experiments (marks E1...), done and next at a glance */
    function projectPage(p) {
      const ex = experiments(p), done = ex.filter(e => statusOf(e) === 'result').length, group = ordered(live.filter(q => (q.folder || null) === (p.folder || null)), pr);
      const R = root.TallyResultFamilies, testName = id => tr((R && R.name && R.name(id)) || id);
      const codes = ex.map((e, i) => 'E' + (i + 1)), used = ex.map((e, i) => (statusOf(e) === 'result' ? codes[i] : null)).filter(Boolean);
      /* the "done when" list: each item ticked only when it can be told from what is kept; none is guessed */
      const chk = (label, ok, extra) => el('span', { class: 'ck1' + (ok ? ' on' : '') }, el('span', { class: 'cbx' + (ok ? ' on' : '') }, ok ? ic('tick') : null), label, extra ? [' ', el('b', { text: extra })] : null);
      const checks = el('div', { class: 'donewhen', role: 'group', 'aria-label': tr('Done when') }, chk(tr('Experiments'), ex.length > 0 && done === ex.length, tr('{a} of {b}', { a: done, b: ex.length })),
        chk(tr('Report'), false), chk(tr('Figures'), false), chk(tr('Statistical methods'), false), chk(tr('Data exports'), false), chk('ARRIVE 2.0', false));
      const title = el('div', { class: 'ptitle' }, el('span', { class: 'dotc', style: '--c:' + colourOf(p) }), ui.renaming === p.id ? titleOf(p) : el('h1', { text: p.name }), pr.pins.includes(p.id) ? ic('pin', 'pin') : null, checks, moreBtn(p, group));
      const cols = ['marker', 'experiment', 'status', 'next', 'effect', 'p'].concat(pr.dtest ? ['test'] : []);
      const th = { marker: '', experiment: tr('Experiment'), status: tr('Status'), next: tr('Next'), effect: tr('Effect (95% CI)'), p: 'p', test: tr('Test') };
      const last = e => (Array.isArray(e.runs) && e.runs.length ? e.runs[e.runs.length - 1] : null);
      const table = el('div', { class: 'exps' + (pr.dtest ? ' withtest' : ''), role: 'table' }, el('div', { class: 'thead', role: 'row' }, cols.map(k => el('span', { role: 'columnheader', class: 'c-' + k, text: th[k] }))));
      ex.forEach((e, i) => {
        const k = statusOf(e), nx = nextOf(k), r = last(e), page = k === 'draft' ? 'plan' : k === 'result' ? 'result' : 'data', eff = effectOf(e);
        table.append(el('div', { class: 'trow', role: 'row', 'data-exp': e.id }, cols.map(c => {
          if (c === 'marker') return el('span', { role: 'cell', class: 'c-marker' }, marker(e.id, codes[i], again));
          if (c === 'experiment') return el('a', { role: 'cell', class: 'c-experiment', href: '#', onclick: ev => { ev.preventDefault(); open(p, page); } }, e.title, ...flagsOf(e).map(bang));
          if (c === 'status') return el('span', { role: 'cell', class: 'st c-status ' + k, text: STATUS[k] });
          if (c === 'next') return el('span', { role: 'cell', class: 'c-next' }, nx === 'run' ? el('a', { class: 'nx runa', href: '#', text: NEXT.run, onclick: ev => { ev.preventDefault(); open(p, 'result'); } }) : nx ? el('span', { class: 'nx', text: NEXT[nx] }) : null);
          if (c === 'effect') return el('span', { role: 'cell', class: 'c-effect', title: eff && eff.method ? eff.method : null, text: eff ? (eff.n ? tr('{n} comparisons', { n: eff.n }) : eff.est + ' (' + eff.ci[0] + ' ' + tr('to') + ' ' + eff.ci[1] + ')') : '' });
          if (c === 'test') return el('span', { role: 'cell', class: 'c-test', text: r ? testName(r.test) : '' });
          return el('span', { role: 'cell', class: 'c-p', text: r && r.p !== null && r.p !== undefined ? (r.p < 0.001 ? '< 0.001' : r.p.toFixed(3)) : '' });
        })));
      });
      const eyePop = ui.dshow ? el('div', { class: 'showpop', role: 'menu' }, el('button', { type: 'button', role: 'menuitemcheckbox', 'aria-checked': String(pr.dtest), onclick: () => { pr.dtest = !pr.dtest; save(); again(); } }, el('span', { class: 'cbx' + (pr.dtest ? ' on' : '') }, pr.dtest ? ic('tick') : null), tr('Test'))) : null;
      table.firstChild.append(el('div', { class: 'showw' }, el('button', { type: 'button', class: 'showb' + (ui.dshow ? ' on' : ''), 'aria-label': tr('Show'), 'aria-expanded': String(!!ui.dshow), onclick: () => { ui.dshow = !ui.dshow; again(); } }, ic('eye')), eyePop));
      /* Outputs: one tile each; a tile with nothing behind it says so in one word and still opens its page (the design's empty state); nothing is counted that is not kept */
      const anySheet = ex.some(e => e.sheet || e.example);
      const tile = (name, state, page, uses, note) => el('button', { type: 'button', class: 'ptile' + (state ? '' : ' empty'), 'data-output': name, onclick: () => open(p, page) },
        el('span', { class: 'pt' }, el('b', { text: name }), note ? el('span', { class: 'num', text: note }) : null),
        el('span', { class: 'pp' }, el('em', { text: state || tr('Nothing yet') })),
        uses && uses.length ? el('span', { class: 'uses' }, uses.map(c => el('span', { class: 'code', text: c }))) : null);
      /* ARRIVE 2.0: the tile counts the checklist items stated by the plan and result (arrive-export.js); it opens the filled checklist here, with its files */
      const AX = root.TallyArriveExport;
      const arriveTile = el('button', { type: 'button', class: 'ptile empty', 'data-output': 'ARRIVE 2.0', 'aria-expanded': String(ui.arrive === p.id),
          onclick: () => { ui.arrive = ui.arrive === p.id ? null : p.id; again(); } },
        el('span', { class: 'pt' }, el('b', { text: 'ARRIVE 2.0' })), el('span', { class: 'pp' }, el('em', { text: tr('Nothing yet') })));
      const arrivePanel = el('div', { class: 'arrivep', hidden: ui.arrive !== p.id });
      if (AX) arriveRows(p).then(r => {
        if (!r || !r.rows.length) return;
        const n = AX.count(r.rows);
        arriveTile.classList.toggle('empty', !n.done);
        if (n.done) arriveTile.querySelector('.pp em').textContent = tr('{a} of {b}', { a: n.done, b: n.total });
        if (ui.arrive !== p.id) return;
        const save = async (what, mime, data) => { try { await A.saveFile(AX.fileName(p, what), data, mime); } catch (x) { A.say(tr('Could not save the file: {m}', { m: (x && x.message) || String(x) }), 'error'); } };
        const meta = { name: p.name }, DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        const btn = (text, run) => el('button', { type: 'button', class: 'btn', text, onclick: run });
        arrivePanel.replaceChildren(
          el('div', { class: 'arh' }, el('h2', { class: 'sh', text: 'ARRIVE 2.0' }),
            btn(tr('Word'), () => save(tr('ARRIVE 2.0 checklist') + '.docx', DOCX, root.TallyReportDocx.build(AX.blocks(r.rows, meta), { title: p.name }))),
            btn('CSV', () => save(tr('ARRIVE 2.0 checklist') + '.csv', 'text/csv', new TextEncoder().encode('\ufeff' + AX.csv(r.rows)))),
            btn(tr('Ethics statement'), () => save(tr('Ethical statement') + '.docx', DOCX, root.TallyReportDocx.build(AX.ethicsBlocks(r.rows, meta), { title: p.name })))),
          el('div', { class: 'artab', role: 'table' }, r.rows.map(x => el('div', { class: 'arow' + (x.status === 'missing' ? ' none' : ''), role: 'row' },
            el('span', { role: 'cell', class: 'ari', text: x.id }), el('span', { role: 'cell', class: 'art', text: x.title }), el('span', { role: 'cell', class: 'arx', text: AX.said(x) })))));
        arrivePanel.hidden = false;
      });
      const outs = el('div', { class: 'outputs' }, el('h2', { class: 'sh', text: tr('Outputs') }), el('div', { class: 'pgrid5' },
        tile(tr('Report'), used.length ? tr('Results: {n}', { n: used.length }) : '', 'report', used),
        tile(tr('Figures'), '', 'figures', []),
        tile(tr('Statistical methods'), used.length ? tr('Results: {n}', { n: used.length }) : '', 'report', used),
        tile(tr('Data exports'), anySheet ? tr('CSV, Excel') : '', 'data', ex.map((e, i) => (e.sheet || e.example ? codes[i] : null)).filter(Boolean)),
        arriveTile));
      /* the trial's send-back file: offered once an experiment has its result (job send-back; Daniel, 25 Nov, Q68) */
      const SB = root.TallySendBack, sendBack = SB && root.TALLY_TRIAL === true && done > 0 ? (() => {
        const now = new Date(), name = SB.fileName(now), A = root.TallyApp;
        /* the questions come from this project's own stored run, whichever project is open (fault 3 of the trial walk, 3 Dec 2026) */
        const text = () => { const T = root.TrialPlayer, Q = root.TallyQuestions, items = SB.load(p.id).items;
          const qs = T && T.flow && Q && Q.state ? SB.questionsOf(Q.state(p.id), T.flow(), (root.TRIAL_QUESTIONS && root.TRIAL_QUESTIONS.screens) || [], items) : [];
          return SB.fileText({ version: root.TALLY_VERSION || '', date: now.toISOString().slice(0, 16).replace('T', ' '), tests: SB.testsOf(p), questions: qs, suggestions: items }); };
        const msg = el('span', { class: 'soft small', 'aria-live': 'polite' });
        return el('div', { class: 'sendback' }, el('h2', { class: 'sh', text: tr('Suggestions') }),
          el('p', { text: tr('Send your suggestions to {address} so we can review and update the features.', { address: SB.ADDRESS }) }),
          el('div', { class: 'sbgo' },
            el('button', { type: 'button', class: 'btn', text: tr('Save file'), onclick: async () => { try { await A.saveFile(name, new TextEncoder().encode(text()), 'text/plain'); } catch (x) { msg.textContent = tr('Could not save the file: {m}', { m: (x && x.message) || String(x) }); } } }),
            el('a', { class: 'btn', href: SB.mailto(name, text()), text: tr('Email Tally') }), msg));
      })() : null;
      return el('div', { class: 'projpage' }, title, table, outs, arrivePanel, sendBack,
        ex.length ? null : el('button', { type: 'button', class: 'er', text: tr('New experiment'), onclick: () => open(p) }));
    }
    const groups = [];
    for (const f of s.folders) groups.push({ name: f.name, icon: true, list: ordered(live.filter(p => p.folder === f.id), pr) });
    groups.push({ name: s.folders.length ? tr('No folder') : '', list: ordered(live.filter(p => !p.folder || !s.folders.some(f => f.id === p.folder)), pr) });
    const full = groups.filter(g => g.list.length);
    const body = pr.view === 'rows' ? (full.length ? [rowsTable(full)] : []) : full.map(g => el('section', { class: 'fg' },
      g.name ? el('h2', {}, g.icon ? ic('folder') : null, g.name) : null, el('div', { class: 'pgrid' }, g.list.map(p => card(p, g.list)))));
    if (gone.length) body.push(el('section', { class: 'fg arch' },
      el('h2', {}, el('button', { type: 'button', 'aria-expanded': String(!!ui.arch), onclick: () => { ui.arch = !ui.arch; again(); } }, ic(ui.arch ? 'chevd' : 'chevr'), tr('Archived'))),
      ui.arch ? (pr.view === 'rows' ? rowsTable([{ name: '', list: gone }]) : el('div', { class: 'pgrid' }, gone.map(p => card(p, gone)))) : null));
    if (!body.length && s.projects.length) body.push(el('p', { class: 'none', text: tr('No project matches.') }));
    /* the Today box (Dashboard Style 19, option B; dashboard-tasks.js): today's steps from what the projects keep, above the cards */
    const todayBox = () => {
      const T = root.TallyTasks; if (!T) return null;
      if (!s.projects.length) return null;
      const st = T.load(), PLN = root.TallyPlan, planReady = a => !!(PLN && PLN.analysis && PLN.analysis(a));
      const r = T.tasksOf(full.flatMap(g => g.list), model, { planReady, done: st.done });
      /* only when a project holds dated tasks (Daniel, 8 Dec 2026: "Show upcoming/today tasks only when projects actually contain dated tasks") */
      if (![...r.today, ...r.next, ...r.attention].some(t => t.date || t.time)) return null;
      const VERBS = { finish: tr('Finish plan'), collect: tr('Add data'), run: tr('Run analysis'), analysed: tr('Analysed'), stamp: tr('Stamp design') };
      const day = t => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
      const refocus = (key, i) => { const rows = [...document.querySelectorAll('#home .tbox li[data-task]')]; const n = rows.find(x => x.dataset.task === key) || rows[Math.min(i, rows.length - 1)]; if (n) n.focus(); };
      const tick = (t, i) => {
        if (t.verb === 'analysed') return;
        if (st.done[t.key] === 1) delete st.done[t.key]; else st.done[t.key] = 1;
        const all = T.tasksOf(s.projects, model, { planReady, done: st.done }); T.prune(st, [...all.today, ...all.attention, ...all.done]); T.save(); again(); refocus(t.key, i);
      };
      const openTask = t => { const p = s.projects.find(q => q.id === t.project); if (p) open(p, t.page); };
      let n = 0;
      const row = (t, time) => {
        const i = n++, verb = VERBS[t.verb];
        return el('li', { class: 'trow1' + (t.done ? ' done' : ''), tabindex: '0', 'data-task': t.key, 'aria-keyshortcuts': 'Enter Space',
          'aria-label': tr('{verb}: {experiment}, {project}', { verb, experiment: t.title, project: t.projectName }) + (t.done ? ', ' + tr('done') : ''),
          onclick: ev => { if (!ev.target.closest('.tick')) openTask(t); },
          onkeydown: ev => { if (ev.target !== ev.currentTarget) return; if (ev.key === 'Enter') { ev.preventDefault(); openTask(t); } else if (ev.key === ' ') { ev.preventDefault(); tick(t, i); } } },
        el('span', { class: 'tw', text: time || '' }),
        el('button', { type: 'button', class: 'tick' + (t.done ? ' on' : ''), tabindex: '-1', 'aria-hidden': 'true', disabled: t.verb === 'analysed' ? '' : null, onclick: () => tick(t, i) }, t.done ? ic('tick') : null),
        el('span', { class: 'tv' }, el('b', { text: verb }), t.flag ? el('span', { class: 'tflag', text: tr('Data in') }) : null),
        el('span', { class: 'te', text: t.title }),
        el('span', { class: 'chip', style: '--c:' + colourOf(s.projects.find(q => q.id === t.project) || {}), title: t.projectName, text: t.chip }));
      };
      const isToday = st.view !== 'next', list = isToday ? r.today : r.next;
      const doneShown = st.showDone ? r.done.filter(t => t.verb !== 'stamp') : [], stampDone = st.showDone ? r.done.filter(t => t.verb === 'stamp') : [];
      const rows = [...list.map((t, i) => row(t, isToday && !i ? tr('Any time') : '')), ...(isToday ? doneShown.map(t => row(t, '')) : [])];
      const set = (k, v) => { st[k] = v; T.save(); again(); };
      const head = el('div', { class: 'thead1' },
        el('div', { class: 'seg', role: 'radiogroup', 'aria-label': tr('Days') },
          el('button', { type: 'button', role: 'radio', 'aria-checked': String(isToday), onclick: () => set('view', 'today') }, tr('Today')),
          el('button', { type: 'button', role: 'radio', 'aria-checked': String(!isToday), onclick: () => set('view', 'next') }, tr('Next days'))),
        el('span', { class: 'tdate', text: isToday ? day(now) : tr('{a} to {b}', { a: day(now + DAY), b: day(now + 7 * DAY) }) }),
        el('button', { type: 'button', class: 'tshow', 'aria-pressed': String(st.showDone), onclick: () => set('showDone', !st.showDone) }, el('span', { class: 'cbx' + (st.showDone ? ' on' : '') }, st.showDone ? ic('tick') : null), tr('Show done')));
      const att = [...r.attention, ...stampDone];
      return el('section', { class: 'tbox', 'aria-label': tr('Today') }, head,
        rows.length ? el('ul', { class: 'tlist' }, rows) : el('p', { class: 'tnone', text: isToday ? tr('Nothing to do today.') : tr('Nothing dated in the next days.') }),
        att.length ? el('div', { class: 'tatt' }, el('h3', { text: tr('Attention') }), el('ul', { class: 'tlist' }, att.map(t => row(t, '')))) : null);
    };
    /* the person's name: this is their program on their computer; kept here only, never sent anywhere */
    const nameBar = ui.naming ? (() => { const inp = el('input', { class: 'nmi', value: pr.name, maxlength: '80', 'aria-label': tr('Your name') });
        const done = ok => { if (ok) { pr.name = String(inp.value || '').replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 80); pr.asked = true; save(); } ui.naming = false; again(); };
        inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); }); setTimeout(() => inp.focus());
        return el('div', { class: 'who' }, inp); })()
      : (pr.name ? el('div', { class: 'who' }, el('button', { type: 'button', class: 'whob', text: pr.name, 'aria-label': tr('Your name: {name}', { name: pr.name }), onclick: () => { ui.naming = true; again(); } })) : null);
    if (cur) return el('div', { class: 'dashmain' }, el('div', { class: 'tlw' }, days.some(d => d.dots.length) ? lane : null, dayList, nameBar), projectPage(cur));
    /* the default screen is calm: the two ways in, then the projects; no timeline ruler, no name bar, tasks only when dated */
    return el('div', { class: 'dashmain' }, nameBar ? el('div', { class: 'tlw' }, nameBar) : null, dhead, todayBox(), tools, ...body,
      s.projects.length ? null : el('p', { class: 'dnone', text: tr('No projects yet.') }));
  }
  /* the red mark: a circle with an exclamation mark; the note shows on hover and on keyboard focus, and is the button's name for a screen reader */
  function bang(kind) {
    const { el } = root.UI, { tr } = root.TALLY_T, I = root.TallyIcons;
    const note = kind === 'figure' ? tr('This is not the most appropriate graph') : tr('This is not the most appropriate test');
    return el('span', { class: 'bang', tabindex: '0', role: 'img', 'aria-label': note, 'data-flag': kind }, el('span', { class: 'i', svg: I.svg('bang') }), el('span', { class: 'tip', role: 'tooltip', text: note }));
  }
  const colourNames = tr => [tr('Green'), tr('Blue'), tr('Orange'), tr('Pink'), tr('Gold'), tr('Sky')];   /* same order as COLOURS */
  const shapeNames = tr => [tr('Rounded square'), tr('Circle'), tr('Triangle'), tr('Diamond'), tr('Hexagon'), tr('Star')];
  /* the mark of an experiment (a button: click, right click or the menu key opens its menu); `again` draws the page anew after a change */
  function marker(expId, code, again) {
    const { el } = root.UI, { tr } = root.TALLY_T, A = root.TallyApp, pr = load();
    const b = el('button', { type: 'button', class: 'mk', 'data-exp': expId, 'aria-haspopup': 'menu', 'aria-label': tr('Mark {code}: change shape or colour', { code }), svg: markerSvg(code, markerOf(expId, pr)) });
    const set = (k, v) => { const m = Object.assign({}, markerOf(expId, pr)); m[k] = v; pr.markers[expId] = m; save(); if (again) again(); else b.replaceChildren(root.UI.safeSvg(markerSvg(code, m))); };
    const menu = e => { e.preventDefault(); e.stopPropagation(); const x = e.clientX, y = e.clientY;
      A.menu(x, y, [[tr('Shape'), () => A.menu(x, y, shapeNames(tr).map((n, i) => [n, () => set('shape', i)]))], [tr('Colour'), () => A.menu(x, y, colourNames(tr).map((n, i) => [n, () => set('colour', i)]))]]); };
    b.addEventListener('click', menu); b.addEventListener('contextmenu', menu);
    return b;
  }
  const arriveCache = {};
  const ui = { arrive: null, dshow: false, naming: false, proj: null, show: false, day: null, renaming: null, drag: null, arch: false };

  root.TallyDash = { askName: () => { ui.naming = true; }, name: () => load().name, render, marker, show: id => { ui.proj = id; }, current: () => ui.proj, model, prefs: load, save, _reset: () => { prefs = null; } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
