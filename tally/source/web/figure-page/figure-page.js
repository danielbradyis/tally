/* Tally figure page (Oscail Office; round 20 designs G-1 to G-6, released to build by Daniel on 22 Nov 2026).
   Entry point for the frame:
     const page = TallyFigurePage.mount(element, { study, host, state });
     page.unmount();          // removes everything this page added
     page.state               // the page record (figures, current figure), plain JSON, for saving with the project
   study: a study as TALLY_SILKWORM gives it ({ title, subject, on, unit, units, groupWord, groupsWord, note,
   measures: [{ id, name, unit, define, groups: [{ name, values }] }] }); host (optional): { save(blob, name) } for
   downloads. state (optional): a page record saved earlier. onChange(state) (optional): called with a copy of the record after each change, undo, redo and reset, to keep it with the project. Load first: stats.js, the figures module
   (tally/source/web/figures/), i18n.js, page-model.js, the icons (TALLY_ICONS), then this file.
   The figure stands alone in the middle (Round 20: no controls above it); every control is in the right panel or
   the ... menu. Every word goes through TALLY_T.tr; text from data reaches the page only as text nodes, and the
   figure's SVG is made by the figures module, which escapes all text.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (text, vars) => root.TALLY_T.tr(text, vars), N_ = root.TALLY_T.N_ || (text => text);   // tr looked up on each use (a new language applies at once); N_ marks words made at load
  const NS = root.TallyFigurePage = root.TallyFigurePage || {};
  const M = () => NS.model;
  const F = () => root.TallyFigures;
  const ICON = name => (root.TALLY_ICONS && root.TALLY_ICONS[name]) || '';
  const VIEWS = [['screen', N_('Screen')], ['a4', N_('A4 page')], ['publication', N_('Publication')]];
  /* four tabs (job figure-fix, Daniel 4 Dec 2026): the list and the old names that still open them live in tabs.js */
  const TABS = NS.TAB_LIST, tabOf = k => NS.TAB_OLD[k] || k, isTab = k => TABS.some(t => t[0] === tabOf(k));
  /* 100 %: the size the round 20 pictures show, a two-column figure (183 mm) 40 rem wide, so the figure grows with the window. */
  const REM_PER_MM = 40 / 183;
  const len = (mmv, z) => (mmv * REM_PER_MM * z / 100).toFixed(3) + 'rem';
  const ZOOMS = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 200, 300, 400];

  /* A small element maker: text only ever as text nodes. */
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
    return e;
  }
  /* An icon from shared/icons (trusted constant markup, never data). */
  function icon(name, cls) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); s.innerHTML = ICON(name); return s; }

  /* Why the open project's datasheet gives no figure yet (study.js hands the hand-over's reason): one plain line. */
  const WHY = {
    empty: N_('The datasheet has no values yet, so there is no figure to draw.'),
    measure: N_('The datasheet does not say yet which column holds your measurements. Open the datasheet and answer the questions beside it.'),
    together: N_('The datasheet does not say yet whether any shared a container. Open the datasheet and answer the questions beside it. No figure is drawn until then.'),
    holder: N_('Your answers say that some shared a container, and the datasheet no longer says which. Open the datasheet: the question is asked again there. No figure is drawn until then.'),
    few: N_('No figure is drawn: "{g}" has only {n} to count, and a comparison needs at least 2 in each group.'),
    other: N_('Tally cannot draw a figure from this datasheet yet.'),
  };
  /* A measure column that is not drawn, named with its reason: never left out silently. */
  const SKIP = {
    values_not_numbers: N_('"{col}" is not drawn: its cell "{value}" is not a number.'),
    fewer_than_2_units_per_group: N_('"{col}" is not drawn: "{g}" has only {n} to count, and a comparison needs at least 2 in each group.'),
    group_without_values: N_('"{col}" is not drawn: "{g}" has no value in it.'),
    no_values: N_('"{col}" is not drawn: it has no values yet.'),
    other: N_('"{col}" is not drawn: Tally cannot read it as measurements yet.'),
  };
  const COLUMN_REASONS = ['values_not_numbers', 'fewer_than_2_units_per_group', 'group_without_values'];
  const cut = v => String(v === undefined || v === null ? '' : v).slice(0, 60);
  function whyNot(k) {
    const d = k && k.detail && typeof k.detail === 'object' ? k.detail : {}, col = cut(k && k.column);
    if (k.reason === 'values_not_numbers') return tr(SKIP.values_not_numbers, { col, value: cut(d.value) });
    if (k.reason === 'fewer_than_2_units_per_group') return tr(SKIP.fewer_than_2_units_per_group, { col, g: cut(d.group), n: Number(d.units) || 0 });
    if (k.reason === 'group_without_values') return tr(SKIP.group_without_values, { col, g: cut(d.group) });
    return tr(k.reason === 'no_values' ? SKIP.no_values : SKIP.other, { col });
  }
  /* units left out of a drawn measure because a value is missing, counted (and the text read as missing, when it was not a blank) */
  function leftLine(k) {
    const n = Number(k.n) || 0, tx = Array.isArray(k.text) ? k.text : [], empty = n - tx.reduce((a, x) => a + (Number(x.count) || 0), 0);
    const parts = [empty > 0 ? tr('{n} empty', { n: empty }) : '', ...tx.map(x => tr("{n} '{text}'", { n: Number(x.count) || 0, text: cut(x.text).slice(0, 20) }))].filter(Boolean).join(', ');
    return tr('"{col}": {n} {units} left out: a value is missing', { col: cut(k.column), n, units: (n === 1 ? k.one : k.many) || (n === 1 ? tr('row') : tr('rows')) }) + (tx.length ? ' (' + parts + ')' : '') + '.';
  }
  /* the lines shown when nothing can be drawn: each column with its own reason where the reason is the column's, else the sheet's one line */
  function whyLines(study) {
    const sk = study && Array.isArray(study.skipped) ? study.skipped : [];
    return sk.length && COLUMN_REASONS.includes(study.reason) ? sk.map(whyNot) : [why(study)];
  }
  function why(study) {
    const r = study && study.reason, d = study && study.detail;
    if (r === 'figure_units') return tr('Use one measurement unit across these columns or plot them separately.');
    if (r === 'figure_group') return tr('Only one group has usable readings. Check the group labels or choose one series.');
    if (r === 'figure_pairs') return tr('The readings cannot be matched safely. Check missing values, exclusions and subject IDs.');
    if (r === 'empty') return tr(WHY.empty);
    if (r === 'label_missing' && (d === 'measure' || d === 'together' || d === 'holder')) return tr(WHY[d]);
    if (r === 'fewer_than_2_units_per_group' && d && typeof d === 'object') return tr(WHY.few, { g: String(d.group).slice(0, 60), n: Number(d.units) || 0 });
    return tr(WHY.other);
  }

  function mount(el, opts) {
    const o = opts || {}, study = o.study, host = o.host || null;
    /* no study to draw (an empty sheet, labels that do not say what is counted): the reason alone, and nothing else */
    if (!study || study.ok === false || !Array.isArray(study.measures) || !study.measures.length) {
      const none = h('div', { class: 'tfp' }, h('div', { class: 'none', role: 'status' }, whyLines(study).map(t => h('p', null, t))));
      el.appendChild(none);
      return { unmount() { none.remove(); }, state: null, ui: null, api: null };
    }
    const known = st => st && Array.isArray(st.figures) && st.figures.length > 0 && st.figures.every(f => f && Array.isArray(f.panels) && f.panels.every(p => p && study.measures.some(m => m.id === p.measure) && (!study.relate || ['scatter', 'fit', 'curve'].includes(p.d && p.d.graph))));
    const page = known(o.state) ? M().clone(o.state) : M().start(study);   // a saved record is used only while every measure it draws is still in the sheet
    /* o.carry: what the page held before the host drew it again from the sheet (a title or a group's name typed here,
       shell.js): the open tab and the undo steps go on (job figure-edit, fault 6); only with the saved record it matches */
    const carry = o.carry && typeof o.carry === 'object' && known(o.state) ? o.carry : null;
    const hist = M().history(page, carry ? carry.hist : null);
    const ui = { view: 'screen', zoom: 100, tab: 'graph', axis: 'y', panel: 0, menu: false, reset: null, grid: false, table: false, clip: null, toast: null };
    let toastTimer = 0;
    function flashToast(msg) {
      ui.toast = msg;
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { ui.toast = null; toastTimer = 0; if (wrap.isConnected) render(); }, 4500);
    }
    if (carry && carry.ui && typeof carry.ui === 'object') {
      const c = carry.ui;
      if (VIEWS.some(v => v[0] === c.view)) ui.view = c.view;
      if (isTab(c.tab)) ui.tab = tabOf(c.tab);
      if (c.axis === 'x' || c.axis === 'y') ui.axis = c.axis;
      if (ZOOMS.includes(c.zoom)) ui.zoom = c.zoom;
      if (Number.isInteger(c.panel) && c.panel >= 0 && c.panel < page.figures[page.current].panels.length) ui.panel = c.panel;
      ui.grid = c.grid === true; ui.table = c.table === true;
    }
    /* saved settings that draw a measure the sheet no longer has are not used, and one line says so (never dropped without a word) */
    if (o.state && Array.isArray(o.state.figures) && o.state.figures.length > 0 && !known(o.state)) ui.note = tr('Your figure settings no longer fit this datasheet, so the figure starts afresh.');
    const wrap = h('div', { class: 'tfp' });
    el.appendChild(wrap);
    const fig = () => page.figures[page.current];
    let last = null;

    /* A change that would stop the figure drawing (an axis that hides values, a size too small) is taken back at once,
       and one line says why (TF-I-5: never cut off a value without the person asking for a break). */
    const REFUSED = { 'label-looks-like-a-result': N_('A label cannot read like a result: P values and stars come only from the tests Tally ran.'), 'break-hides-data': N_('The break would hide some values.'), 'break-range': N_('The break must lie inside the axis, from a lower to a higher value.'), 'break-not-for-bars': N_('A bar is read from the axis start, so its axis cannot break.'), 'axis-hides-data': N_('That range would hide some values. Use an axis break to leave a part out.'), 'too-small': N_('The figure is too small for that.'), 'axis-range': N_('That range is not usable.') };
    /* what the person changed is handed to the host to keep with the project (o.onChange), so the report and a later visit use it */
    const touched = () => { if (typeof o.onChange === 'function') o.onChange(M().clone(page)); };
    /* one style for all figures of an analysis (Daniel, 4 Dec 2026): unless the person chose "This figure", a change of look is laid on every figure,
       and "Same y axis" keeps one range for the figures of a measure */
    const shared = pg => {
      if (pg.figures.length < 2) return;
      if (pg.scope !== 'this') NS.share.look(pg);
      if (pg.sameY === true) NS.share.sameY(pg, study, F());
    };
    /* Part A decision 10, Part B must-have 7: the first time a change goes to every figure of the analysis, one calm line
       says so and how to change one only; shown once (page.notedAll, kept with the project) */
    const others = pg => JSON.stringify(pg.figures.filter((f, i) => i !== pg.current));
    function change(fn) {
      ui.info = null;
      const before = page.figures.length > 1 && !page.notedAll && !ui.notedAll ? others(page) + '|' + page.current + '|' + page.figures.length : null;
      hist.change(pg => { fn(pg); shared(pg); });
      const r = M().draw(fig(), study, F());
      if (!r.ok) { hist.undo(); hist.dropRedo(); ui.note = tr(REFUSED[r.reason] || N_('That change cannot be drawn.')); } else {
        ui.note = null;
        if (before !== null && page.scope !== 'this' && page.figures.length > 1 && others(page) + '|' + page.current + '|' + page.figures.length !== before && before.endsWith('|' + page.current + '|' + page.figures.length)) { ui.notedAll = true; page.notedAll = true; ui.info = tr('All {n} figures of this analysis changed. To change this one alone, choose This figure under Apply to (Page & Looks).', { n: page.figures.length }); }
        touched();
      }
      render();
    }

    /* ---------- the middle: the figure alone ---------- */
    function switchView(k) {
      if (ui.view === k && !ui.table) return;
      ui.view = k; ui.table = false; ui.zoom = 100;
      ui.tab = k === 'screen' ? ui.tab : 'page';
      render(); fitStep();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fitStep);
    }
    function zoomStep(d) {
      const i = ZOOMS.findIndex(z => z >= ui.zoom);
      const next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (ZOOMS[i] === ui.zoom ? i : d < 0 ? i : i - 1) + d))];
      ui.zoom = Math.max(ZOOMS[0], Math.min(ZOOMS[ZOOMS.length - 1], next));
      render();
    }
    function topBar() {
      return h('div', { class: 'fl' },
        h('div', { class: 'zm', title: tr('Zoom the figure (or hold Ctrl and scroll the mouse wheel)') },
          h('button', { type: 'button', 'aria-label': tr('Zoom out'), onclick: () => zoomStep(-1) }, '−'),
          h('span', { class: 'zv' }, tr('{n} %', { n: ui.zoom })),
          h('button', { type: 'button', 'aria-label': tr('Zoom in'), onclick: () => zoomStep(1) }, '+'),
          h('button', { type: 'button', onclick: fit, title: tr('Scale figure to fit the available canvas') }, tr('Fit'))),
        h('span', { class: 'sg', role: 'group' }, VIEWS.map(([k, w]) => h('button', { type: 'button', class: ui.view === k ? 'on' : '', 'aria-pressed': ui.view === k ? 'true' : 'false', onclick: () => switchView(k) }, tr(w)))),
        h('button', { type: 'button', class: 'more' + (ui.menu ? ' on' : ''), 'aria-label': tr('More figure options'), title: tr('Switch figure, align multi-panel axes, toggle grid, or reset'), 'aria-expanded': ui.menu ? 'true' : 'false', onclick: () => { ui.menu = !ui.menu; render(); } }, icon('more')));
    }
    /* What the middle shows and how big it is in mm: the figure (Screen) or a sheet (A4 page, Publication). */
    const shownSize = () => (ui.view === 'screen' ? (last && last.ok ? { w: last.w, h: null } : null) : NS.sheets && NS.sheets.size(api));
    function zoomThatFits(cap) {
      const host = wrap.querySelector(ui.view === 'screen' ? '.stage' : '.sheetbg'), sz = shownSize();
      if (!host || !sz || !host.clientWidth) return null;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, px = v => v * REM_PER_MM * rem / 100;
      let z = host.clientWidth / px(sz.w) * (ui.view === 'screen' ? 1 : 0.96);   // a sheet keeps a grey edge round it
      if (sz.h) z = Math.min(z, host.clientHeight / px(sz.h) * 0.96);
      return cap ? ZOOMS.filter(s => s <= Math.min(cap, z)).pop() || ZOOMS[0] : Math.max(ZOOMS[0], Math.min(400, Math.floor(z)));
    }
    function fit() { const z = zoomThatFits(null); if (z) { ui.zoom = z; render(); } }
    /* On opening a view: the largest step up to 200 % at which the whole of it fits (150 to 200 % when the window has room, lower only when it is too small; Daniel, 4 Dec 2026). */
    function fitStep() { const z = zoomThatFits(200); if (z && z !== ui.zoom) { ui.zoom = z; render(); } }
    function figureNode(r) {
      const box = h('div', { class: 'fig' });
      if (!r.ok) { box.appendChild(h('p', { class: 'err' }, tr('This figure cannot be drawn ({why}).', { why: root.TallyResultFamilies.figureReason(r.reason, tr) }))); return box; }
      box.innerHTML = r.svg;           // made by the figures module, which escapes every text
      const s = box.firstElementChild;
      if (s) { s.setAttribute('class', 'g'); s.style.width = len(r.w, ui.zoom); s.style.height = len(r.h, ui.zoom); }
      if (Number.isInteger(ui.noteSel) && s) { const n = s.querySelector('[data-el="note"][data-note="' + ui.noteSel + '"]'); if (n) n.setAttribute('class', 'sel'); else ui.noteSel = null; }
      let draggedLabel = false;
      box.addEventListener('pointerdown', e => {
        if (ui.view !== 'screen' || ui.pick || e.button !== 0) return;
        const eqBox = e.target.closest && e.target.closest('[data-el="fit-eq"]');
        const lbl = !eqBox && e.target.closest && e.target.closest('[data-ptlabel]');
        if ((!lbl && !eqBox) || !s || !s.getScreenCTM) return;
        const m = s.getScreenCTM(); if (!m) return;
        const dragEl = eqBox || lbl;
        const gEl = dragEl.closest('[data-el="figure"]'), pi = gEl ? +gEl.getAttribute('data-item') : 0;
        if (!Number.isInteger(pi) || !fig().panels[pi]) return;
        const key = lbl ? lbl.getAttribute('data-ptlabel') : null;
        if (lbl && !key) return;
        e.preventDefault();
        const inv = m.inverse();
        const startPt = new DOMPoint(e.clientX, e.clientY).matrixTransform(inv);
        const curPos = eqBox
          ? ((fig().panels[pi].d.fit && fig().panels[pi].d.fit.eqPos) || { dx: 0, dy: 0 })
          : ((fig().panels[pi].d.labelPos && fig().panels[pi].d.labelPos[key]) || { dx: 0, dy: 0 });
        const baseDx = Number.isFinite(curPos.dx) ? curPos.dx : 0, baseDy = Number.isFinite(curPos.dy) ? curPos.dy : 0;
        const MM = 25.4 / 72;
        let moved = false, lastDxPt = 0, lastDyPt = 0;
        const onMove = ev => {
          const curPt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(inv);
          lastDxPt = curPt.x - startPt.x; lastDyPt = curPt.y - startPt.y;
          if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 2) moved = true;
          if (moved) dragEl.setAttribute('transform', 'translate(' + lastDxPt.toFixed(2) + ' ' + lastDyPt.toFixed(2) + ')');
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          if (!moved) return;
          draggedLabel = true;
          setTimeout(() => { draggedLabel = false; }, 0);
          const dx = Math.round((baseDx + lastDxPt * MM) * 100) / 100;
          const dy = Math.round((baseDy + lastDyPt * MM) * 100) / 100;
          if (eqBox) {
            ui.panel = pi;
            change(() => {
              const d = fig().panels[pi].d;
              d.fit = Object.assign({}, d.fit, { eqPos: { dx: Math.max(-120, Math.min(120, dx)), dy: Math.max(-120, Math.min(120, dy)) } });
            });
            return;
          }
          const [gi] = key.split(':').map(Number);
          ui.panel = pi; ui.point = { panel: pi, key, g: gi }; ui.tab = 'points'; ui.table = false;
          change(() => {
            const d = fig().panels[pi].d;
            d.labelPos = Object.assign({}, d.labelPos, { [key]: { dx: Math.max(-80, Math.min(80, dx)), dy: Math.max(-80, Math.min(80, dy)) } });
          });
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });
      box.addEventListener('click', e => {
        if (draggedLabel) return;
        const nt = e.target.closest && e.target.closest('[data-el="note"]');
        if (nt) { ui.noteSel = +nt.getAttribute('data-note'); render(); return; }
        if (Number.isInteger(ui.noteSel)) ui.noteSel = null;
        const hit = ui.view === 'screen' ? pointAt(s, r, e) : null;
        if (hit && ui.pick && NS.pick) { ui.panel = hit.item; NS.pick(api, hit); return; }
        const g = e.target.closest('[data-el="figure"]'), i = hit ? hit.item : g ? +g.getAttribute('data-item') : null;
        /* any other part (Part B, must-have 2): its settings open beside it, scrolled to and highlighted */
        const part = !hit && ui.view === 'screen' && !ui.pick ? partAt(e.target) : null;
        if (part) { ui.point = null; pickPart(part); return; }
        if (i === null) { if (ui.el || ui.point || ui.sel) { ui.el = null; ui.hl = null; ui.point = null; ui.sel = null; render(); } return; }   // the empty page: the whole figure again
        /* clicking a single point selects THAT point cleanly (no giant box over the whole panel); Ctrl/Shift selects groups */
        const many = e.ctrlKey || e.metaKey || e.shiftKey, was = ui.sel && ui.sel.panel === i ? ui.sel.groups : [];
        if (hit && many) {
          ui.point = null;
          ui.sel = { panel: i, groups: was.includes(hit.g) ? was.filter(x => x !== hit.g) : was.concat(hit.g) };
          ui.tab = 'points'; ui.table = false; ui.el = null; ui.hl = null;
        } else if (hit) {
          ui.point = { panel: i, key: hit.key, g: hit.g };
          ui.sel = null; ui.el = null; ui.hl = null;
          ui.tab = 'points'; ui.table = false;
        } else {
          ui.point = null; ui.sel = null; ui.el = null; ui.hl = null;
        }
        ui.panel = i; render();
      });
      /* right-click a single point on the graph: label, ring, hide, or format its group directly */
      box.addEventListener('contextmenu', e => {
        if (ui.view !== 'screen') return;
        const hit = pointAt(s, r, e);
        if (!hit || !root.TallyApp || !root.TallyApp.menu) return;
        e.preventDefault();
        ui.panel = hit.item;
        const p = fig().panels[hit.item], pts = (p && p.d && p.d.marks && p.d.marks.points) || {}, pm = pts[hit.key] || {};
        const toggleMark = field => change(() => {
          const d = fig().panels[hit.item].d;
          d.marks = Object.assign({}, d.marks); d.marks.points = Object.assign({}, d.marks.points);
          const o = Object.assign({}, d.marks.points[hit.key]);
          if (o[field] === true) delete o[field]; else o[field] = true;
          if (Object.keys(o).length) d.marks.points[hit.key] = o; else delete d.marks.points[hit.key];
        });
        root.TallyApp.menu(e.clientX, e.clientY, [
          [tr('Label this point\u2026'), () => { ui.point = { panel: hit.item, key: hit.key, g: hit.g }; ui.tab = 'points'; ui.table = false; render(); const b = wrap.querySelector('.rp .form input[aria-label="' + tr('Point label') + '"]'); if (b) { b.focus(); b.select(); } }],
          [pm.ring ? tr('Remove ring from this point') : tr('Ring this point'), () => { ui.point = { panel: hit.item, key: hit.key, g: hit.g }; toggleMark('ring'); }],
          [pm.hidden ? tr('Show this point') : tr('Hide this point'), () => { ui.point = { panel: hit.item, key: hit.key, g: hit.g }; toggleMark('hidden'); }],
          null,
          [tr('Format this group'), () => { ui.point = null; ui.sel = { panel: hit.item, groups: [hit.g] }; ui.tab = 'points'; ui.table = false; render(); }],
        ]);
      });
      /* double-click words: edited in place with the format bar; the analysis's own words stay, and one line says why (must-have 3) */
      box.addEventListener('dblclick', e => {
        if (ui.view !== 'screen' || ui.pick) return;
        const part = partAt(e.target); if (!part) return;
        e.preventDefault();
        if (PARTS[part.kind].text) { pickPart(part, true); startEdit(part); } else if (PARTS[part.kind].locked) { ui.info = tr(FROM_ANALYSIS); render(); }
      });
      /* the keyboard: Tab and Shift+Tab go through the parts, Enter opens the part's settings, F2 edits its words, Esc lets it go */
      if (ui.view === 'screen' && r.ok) {
        box.setAttribute('tabindex', '0'); box.setAttribute('role', 'group');
        box.setAttribute('aria-label', tr('Figure') + (ui.el && PARTS[ui.el.kind] ? ': ' + partName(ui.el) : ''));
        box.addEventListener('keydown', e => {
          if (e.target !== box) return;
          const list = partList(), at = ui.el ? list.findIndex(x => x.panel === ui.el.panel && x.kind === ui.el.kind && x.g === ui.el.g) : -1;
          if (e.key === 'Tab') {
            const k = at + (e.shiftKey ? -1 : 1);
            if ((at < 0 && e.shiftKey) || k < 0 || k >= list.length) { if (ui.el) { ui.el = null; ui.hl = null; ui.sel = null; render(); } return; }   // past the last part: on, as Tab would
            e.preventDefault(); ui.figFocus = true; pickPart(list[k]); return;
          }
          if (e.key === 'Enter' && ui.el) { e.preventDefault(); const c = wrap.querySelector('.rp .form .r.hl'), f = c && c.querySelector('button, input, select'); if (f) f.focus(); return; }
          if (e.key === 'F2' && ui.el && PARTS[ui.el.kind].text) { e.preventDefault(); startEdit(ui.el); return; }
          if (e.key === 'Escape' && ui.el) { e.preventDefault(); ui.el = null; ui.hl = null; ui.sel = null; ui.figFocus = true; render(); }
        });
      }
      if (ui.grid || (ui.sel && ui.view === 'screen') || (ui.point && ui.view === 'screen') || ui.pick) box.appendChild(guides(r));
      return box;
    }
    /* The point under a click (within 2 mm, or its own size): { item, g, k, key } or null. Positions come from the
       drawing (panel items carry each point in pt inside their figure). */
    function pointAt(svg, r, e) {
      if (!svg || !r.ok || !svg.getScreenCTM) return null;
      const m = svg.getScreenCTM(); if (!m) return null;
      const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()), pt = 72 / 25.4;
      let best = null;
      r.items.forEach((it, i) => { if (it.ok && Array.isArray(it.points)) for (const p of it.points) {
        const dx = q.x - (it.x * pt + p.x), dy = q.y - (it.y * pt + p.y), dist = Math.hypot(dx, dy);
        if (dist <= Math.max(2 * pt, p.r * 1.5) && (!best || dist < best.dist)) best = { item: i, g: p.g, k: p.k, key: p.g + ':' + p.k, dist };
      } });
      return best;
    }
    /* ---------- the parts of a figure (Part B, must-haves 2 and 3) ----------
       Each part the figures module names (data-el) opens the Part A tab and row that change it. text: its words can be
       edited in place; locked: its words are the analysis's own (P values, the marks of the statistics). */
    const PARTS = {
      points: { tab: 'points', row: 'Shape', name: N_('Points') },
      summary: { tab: 'graph', row: 'Show', head: 'Error bars', name: N_('Error bars'), locked: true },
      interval: { tab: 'graph', row: 'Show', head: 'Error bars', name: N_('Error bars'), locked: true },
      bars: { tab: 'points', row: 'Fill', name: N_('Bars'), locked: true },
      'y-axis': { tab: 'axes', axis: 'y', row: 'Range', name: N_('Y axis') },
      'y-title': { tab: 'axes', axis: 'y', row: 'y title', name: N_('Y axis title'), text: 'y-title' },
      'x-axis': { tab: 'axes', axis: 'x', row: 'Group width', name: N_('X axis') },
      'x-labels': { tab: 'axes', axis: 'x', row: 'Names in bold', name: N_('Group name'), text: 'group' },
      'x-title': { tab: 'axes', axis: 'x', row: 'x title', name: N_('X axis title'), text: 'x-title' },
      legend: { tab: 'page', row: 'Key', name: N_('Key') },
      'fit-line': { tab: 'points', row: 'Line colour', head: 'Trend line & band', name: N_('Trend line') },
      pairs: { tab: 'graph', row: 'P value brackets', name: N_('P value brackets'), locked: true },
      letter: { tab: 'graph', row: 'Letters', name: N_('Panel letter') },
      caption: { tab: 'axes', row: 'Show', name: N_('Caption'), text: 'caption' },   // the Show row under the Caption heading (polish, 5 Dec 2026)
    };
    const ALIAS = { 'y-labels': 'y-axis', key: 'legend', band: 'fit-line', 'band-edges': 'fit-line', 'fit-eq': 'fit-line' };
    const FROM_ANALYSIS = N_('These words come from the analysis, so they change only with it.');
    const partName = el => tr(PARTS[el.kind].name) + (fig().panels.length > 1 && el.kind !== 'caption' ? ' ' + String.fromCharCode(65 + el.panel) : '');
    /* the part under a click: { panel, kind, g } (g: a group name's place in the measure's own list) or null */
    function partAt(t) {
      if (!t || !t.closest) return null;
      if (t.closest('.cap')) return t.closest('.cap .lk') ? { panel: 0, kind: 'caption', locked: true } : { panel: 0, kind: 'caption' };
      let n = t.closest('[data-el]');
      while (n && !(PARTS[n.getAttribute('data-el')] || ALIAS[n.getAttribute('data-el')])) n = n.parentElement && n.parentElement.closest('[data-el]');
      if (!n) return null;
      const kind = ALIAS[n.getAttribute('data-el')] || n.getAttribute('data-el'), g0 = n.closest('[data-el="figure"]'), panel = g0 ? +g0.getAttribute('data-item') : +(n.getAttribute('data-item') || 0);
      const out = { panel: Number.isInteger(panel) ? panel : 0, kind };
      if (kind === 'fit-line') {
        const dgEl = t.closest && t.closest('[data-group]');
        const dg = dgEl ? Number(dgEl.getAttribute('data-group')) : NaN;
        if (Number.isInteger(dg) && dg >= 0) out.g = dg;
      }
      if (kind === 'x-labels') {
        const p = fig().panels[out.panel], m = p && study.measures.find(x => x.id === p.measure);
        if (p && ['scatter', 'fit', 'curve'].includes(p.d && p.d.graph)) { out.kind = 'x-axis'; return out; }
        const tx = t.closest('text'), xs = [...new Set([...n.querySelectorAll('text')].map(x => x.getAttribute('x')))], k = tx ? xs.indexOf(tx.getAttribute('x')) : -1;
        if (k >= 0 && m) { const g = M().ordered(m, p.d)[k]; out.g = m.groups.indexOf(g); }
      }
      return out;
    }
    /* the parts in reading order, for Tab: each panel's letter, y title, y axis, points, group names, x title, brackets, key; then the caption */
    function partList() {
      const svg = wrap.querySelector('.stage svg.g'), out = [];
      if (!svg) return out;
      const order = ['letter', 'y-title', 'y-axis', 'points', 'x-labels', 'x-title', 'pairs', 'legend'];
      fig().panels.forEach((p, i) => {
        const g = svg.querySelector('[data-el="figure"][data-item="' + i + '"]'), has = k => (k === 'letter' ? svg.querySelector('[data-el="letter"][data-item="' + i + '"]') : g && g.querySelector('[data-el="' + k + '"]' + (k === 'y-axis' ? ',[data-el="y-labels"]' : k === 'legend' ? ',[data-el="key"]' : '')));
        for (const k of order) if (has(k)) out.push({ panel: i, kind: k });
      });
      if (wrap.querySelector('.stage + .cap, .centre > .cap')) out.push({ panel: 0, kind: 'caption' });
      return out;
    }
    /* pick a part: its tab, the row that changes it scrolled to and highlighted, an outline round it on the figure */
    function pickPart(el, quiet) {
      const P = PARTS[el.kind];
      ui.el = { panel: el.panel, kind: el.kind, g: el.g }; ui.panel = Math.min(el.panel, fig().panels.length - 1); ui.table = false; ui.info = null;
      ui.tab = P.tab; if (P.axis) ui.axis = P.axis;
      const curP = fig().panels[ui.panel];
      ui.hl = (el.kind === 'x-axis' && curP && ['scatter', 'fit', 'curve'].includes(curP.d && curP.d.graph)) ? 'Range' : P.row;
      ui.hlNew = true;
      if (el.kind === 'fit-line') ui.fitGroup = Number.isInteger(el.g) ? el.g : null;
      if (el.kind !== 'points') ui.sel = null;
      if (quiet !== true) render();
    }
    /* the screen box round a part (the union of its drawn pieces) */
    function partBox(el) {
      if (el.kind === 'caption') { const c = wrap.querySelector('.centre > .cap'); return c ? c.getBoundingClientRect() : null; }
      const svg = wrap.querySelector('.stage svg.g'); if (!svg) return null;
      const g = el.kind === 'letter' ? svg : svg.querySelector('[data-el="figure"][data-item="' + el.panel + '"]'); if (!g) return null;
      const sel = el.kind === 'letter' ? '[data-el="letter"][data-item="' + el.panel + '"]' : el.kind === 'y-axis' ? '[data-el="y-axis"],[data-el="y-labels"]' : el.kind === 'legend' ? '[data-el="legend"],[data-el="key"]' : '[data-el="' + el.kind + '"]';
      let ns = [...g.querySelectorAll(sel)];
      if (el.kind === 'x-labels' && Number.isInteger(el.g)) { const n = ns[0], p = fig().panels[el.panel], m = p && study.measures.find(x => x.id === p.measure); if (n && m) { const k = M().ordered(m, p.d).indexOf(m.groups[el.g]), xs = [...new Set([...n.querySelectorAll('text')].map(x => x.getAttribute('x')))]; ns = [...n.querySelectorAll('text')].filter(x => x.getAttribute('x') === xs[k]); } }
      const rs = ns.map(n => n.getBoundingClientRect()).filter(b => b.width || b.height);
      if (!rs.length) return null;
      return { left: Math.min(...rs.map(b => b.left)), top: Math.min(...rs.map(b => b.top)), right: Math.max(...rs.map(b => b.right)), bottom: Math.max(...rs.map(b => b.bottom)) };
    }
    /* after each drawing: the outline round the part picked, and its row in the panel highlighted and in view */
    function marked() {
      const old = wrap.querySelector('.selbox'); if (old) old.remove();
      if (ui.el && ui.view === 'screen') {
        const b = partBox(ui.el), host = ui.el.kind === 'caption' ? wrap.querySelector('.centre') : wrap.querySelector('.stage .fig');
        if (b && host) {
          const h0 = host.getBoundingClientRect(), pad = 2, d = h('div', { class: 'selbox', 'aria-hidden': 'true' });
          Object.assign(d.style, { left: (b.left - h0.left + host.scrollLeft - pad) + 'px', top: (b.top - h0.top + host.scrollTop - pad) + 'px', width: (b.right - b.left + 2 * pad) + 'px', height: (b.bottom - b.top + 2 * pad) + 'px' });
          host.appendChild(d);
        }
      }
      if (ui.hl && !ui.table) {
        const rows = [...wrap.querySelectorAll('.rp .form [data-row]')], row = rows.find(x => x.getAttribute('data-row') === ui.hl) || null;
        const head = !row && ui.el && PARTS[ui.el.kind] && PARTS[ui.el.kind].head ? [...wrap.querySelectorAll('.rp .form .grp')].find(x => x.textContent === tr(PARTS[ui.el.kind].head)) : null, at = row || head;
        if (at) { at.classList.add('hl'); if (ui.hlNew && at.scrollIntoView) at.scrollIntoView({ block: 'nearest' }); }
        ui.hlNew = false;
      }
      if (ui.figFocus) { ui.figFocus = false; const f = wrap.querySelector('.stage .fig'); if (f) f.focus(); }
    }
    /* words edited in place, with the format bar (format-bar.js): over the drawn words, at their size on screen */
    function startEdit(el) {
      const FB = root.TallyFormatBar, P = PARTS[el.kind], T = NS.texts && NS.texts[P.text];
      if (!FB || !T) return;
      if (el.kind === 'caption') return editCaption();
      const svg = wrap.querySelector('.stage svg.g'), b = partBox(el), host = wrap.querySelector('.stage .fig');
      if (!svg || !b || !host) return;
      const p = fig().panels[ui.panel], d = p.d, rich = d.rich || {}, now = T.get(api, el.g);
      const stored = el.kind === 'x-labels' ? (rich.groups || {})[el.g] : rich[P.text];
      const R = F().rich, runs = R.fits(stored, now) || [{ text: now }];
      const vb = svg.viewBox && svg.viewBox.baseVal, scale = vb && vb.width ? svg.getBoundingClientRect().width / vb.width : 1;
      const t0 = (el.kind === 'x-labels' ? null : svg.querySelector('[data-el="figure"][data-item="' + el.panel + '"] [data-el="' + el.kind + '"] text')) || svg.querySelector('[data-el="figure"][data-item="' + el.panel + '"] [data-el="x-labels"] text');
      const pt = t0 ? parseFloat(t0.getAttribute('font-size')) || 9 : 9, bold = t0 && t0.getAttribute('font-weight') === 'bold';
      const h0 = host.getBoundingClientRect(), box = h('div', { class: 'ined' + (el.kind === 'y-title' ? ' rot' : ''), 'aria-label': tr('Edit {part}', { part: partName(el) }) });
      const cx = (b.left + b.right) / 2 - h0.left, cy = (b.top + b.bottom) / 2 - h0.top;
      Object.assign(box.style, { left: cx + 'px', top: cy + 'px', fontSize: (pt * scale) + 'px', fontWeight: bold ? '700' : '400' });
      host.appendChild(box);
      ui.editing = true;
      FB.edit(box, runs, { size: pt,
        onDone: out => { ui.editing = false; ui.figFocus = true; box.remove(); const c = trimRuns(R.clean(out) || []), v = R.plain(c).replace(/\s+/g, ' ').trim(); if (v === now && !R.formatted(c) && !R.fits(stored, now)) return render(); T.set(api, v, c, el.g); },
        onCancel: () => { ui.editing = false; ui.figFocus = true; box.remove(); render(); } });
    }
    /* the caption's title (after "Figure 1. "), edited where it stands; the rest of the caption stays the analysis's own */
    function editCaption() {
      const FB = root.TallyFormatBar, cap = wrap.querySelector('.centre > .cap'), t = cap && cap.querySelector('.ct');
      if (!FB || !t) return;
      const R = F().rich, pieces = last && last.ok ? last.caption.filter(c => c.edit === 'title') : [];
      const runs = pieces.length ? pieces.map(c => { const o = Object.assign({}, c); delete o.edit; return o; }) : [{ text: t.textContent, bold: true }];
      ui.editing = true;
      FB.edit(t, runs, { size: 10,
        onDone: out => { ui.editing = false; ui.figFocus = true; const c = trimRuns(R.clean(out) || []); NS.texts.caption.set(api, R.plain(c).trim(), c); },
        onCancel: () => { ui.editing = false; ui.figFocus = true; render(); } });
    }
    const trimRuns = rs => F().rich.squash(rs);   /* the runs tidied as the words are (review fix 6) */
    /* Grid: dashed guides through each panel's 0,0 (where its axes meet) and the outline of an empty cell. Screen only. */
    function guides(r) {
      const NSV = 'http://www.w3.org/2000/svg', g = document.createElementNS(NSV, 'svg');
      g.setAttribute('class', 'guides'); g.setAttribute('viewBox', `0 0 ${r.w} ${r.h}`); g.setAttribute('aria-hidden', 'true');
      g.style.width = len(r.w, ui.zoom); g.style.height = len(r.h, ui.zoom);
      const line = (x1, y1, x2, y2, cls) => { const l = document.createElementNS(NSV, 'line'); [['x1', x1], ['y1', y1], ['x2', x2], ['y2', y2]].forEach(([k, v]) => l.setAttribute(k, v.toFixed(2))); l.setAttribute('class', cls); g.appendChild(l); };
      const xs = new Set(), ys = new Set();
      if (ui.grid) for (const it of r.items) if (it.ok && it.plot) { const x = it.x + it.plot.x, y = it.y + it.plot.y + it.plot.h; xs.add(x.toFixed(2)); ys.add(y.toFixed(2)); line(x - 3, y, x + 3, y, 'o'); line(x, y - 3, x, y + 3, 'o'); }
      xs.forEach(x => line(+x, 0, +x, r.h, 'd')); ys.forEach(y => line(0, +y, r.w, +y, 'd'));
      // the groups picked (a dashed box round each, still 01) and, while picking, the points hidden from view (so one can be shown again)
      const MM = 25.4 / 72, rect = (x, y, w, h, cls) => { const e = document.createElementNS(NSV, 'rect'); [['x', x], ['y', y], ['width', w], ['height', h], ['rx', 1.5]].forEach(([k, v]) => e.setAttribute(k, v.toFixed(2))); e.setAttribute('class', cls); g.appendChild(e); };
      const it = r.items[ui.sel ? ui.sel.panel : -1];
      if (it && it.ok && Array.isArray(it.points)) for (const gi of ui.sel.groups) {
        const ps = it.points.filter(p => p.g === gi); if (!ps.length) continue;
        const xs2 = ps.map(p => p.x * MM), ys2 = ps.map(p => p.y * MM), pad = 2;
        rect(it.x + Math.min(...xs2) - pad, it.y + Math.min(...ys2) - pad, Math.max(...xs2) - Math.min(...xs2) + 2 * pad, Math.max(...ys2) - Math.min(...ys2) + 2 * pad, 's');
      }
      if (ui.pick) r.items.forEach((x, i) => { const mp = ((fig().panels[i] || {}).d || {}).marks; const pts = mp && mp.points ? mp.points : {}; if (x.ok && Array.isArray(x.points)) for (const p of x.points) if (pts[p.g + ':' + p.k] && pts[p.g + ':' + p.k].hidden) { const c = document.createElementNS(NSV, 'circle'); c.setAttribute('cx', (x.x + p.x * MM).toFixed(2)); c.setAttribute('cy', (x.y + p.y * MM).toFixed(2)); c.setAttribute('r', (p.r * MM).toFixed(2)); c.setAttribute('class', 'hid'); g.appendChild(c); } });
      // single selected point ring (sticks until cleared or another point is clicked)
      if (ui.point) { const x = r.items[ui.point.panel], q = x && x.ok && x.points ? x.points.find(p => p.g + ':' + p.k === ui.point.key) : null; if (q) { const c = document.createElementNS(NSV, 'circle'); c.setAttribute('cx', (x.x + q.x * MM).toFixed(2)); c.setAttribute('cy', (x.y + q.y * MM).toFixed(2)); c.setAttribute('r', (Math.max(q.r * MM * 2.1, 2.2)).toFixed(2)); c.setAttribute('class', 'ptsel'); g.appendChild(c); } }
      // the first point of a line between points, ringed until the second is picked (still 08)
      if (ui.pick === 'link' && ui.linkA) { const x = r.items[ui.linkA.panel], q = x && x.ok && x.points ? x.points.find(p => p.g + ':' + p.k === ui.linkA.key) : null; if (q) { const c = document.createElementNS(NSV, 'circle'); c.setAttribute('cx', (x.x + q.x * MM).toFixed(2)); c.setAttribute('cy', (x.y + q.y * MM).toFixed(2)); c.setAttribute('r', (q.r * MM * 2.2).toFixed(2)); c.setAttribute('class', 'first'); g.appendChild(c); } }
      if (!ui.grid) return g;
      for (const c of r.empty || []) { const e = document.createElementNS(NSV, 'rect'); [['x', c.x], ['y', c.y], ['width', c.w], ['height', c.h]].forEach(([k, v]) => e.setAttribute(k, v.toFixed(2))); e.setAttribute('class', 'e'); g.appendChild(e); }
      return g;
    }
    /* The ... menu: figures, a new figure, lining up, the grid, locking the origin, and Reset (with plain hover explainers). */
    function menuNode() {
      const toggle = (words, on, fn, tip) => h('button', { type: 'button', role: 'menuitemcheckbox', 'aria-checked': on ? 'true' : 'false', title: tip ? tr(tip) : null, onclick: fn }, tr(words), h('span', { class: 'tg' + (on ? ' on' : '') }, h('i')));
      const item = (words, fn, cls, tip) => h('button', { type: 'button', role: 'menuitem', class: cls === 'off' ? null : cls || null, disabled: cls === 'off' ? true : null, title: tip ? tr(tip) : null, onclick: fn }, tr(words));
      const m = h('div', { class: 'menu', role: 'menu' },
        h('button', { type: 'button', role: 'menuitem', title: tr('Switch between figures in this project'), 'aria-expanded': ui.list ? 'true' : 'false', onclick: () => { ui.list = !ui.list; render(); } }, fig().name, icon(ui.list ? 'chevron-up' : 'chevron-down')),
        ui.list ? page.figures.map((f, i) => h('button', { type: 'button', role: 'menuitemradio', class: 'sub' + (i === page.current ? ' on' : ''), 'aria-checked': i === page.current ? 'true' : 'false', onclick: () => { page.current = i; ui.list = false; ui.menu = false; render(); } }, f.name)) : null,
        ui.list && page.figures.length > 1 ? item(N_('Move earlier'), () => moveFig(-1), page.current === 0 ? 'off' : null, N_('Move this figure earlier in the figure order')) : null,
        ui.list && page.figures.length > 1 ? item(N_('Move later'), () => moveFig(1), page.current === page.figures.length - 1 ? 'off' : null, N_('Move this figure later in the figure order')) : null,
        item(N_('New figure'), () => { ui.menu = false; change(pg => { const n = pg.figures.length + 1; const prev = pg.current; pg.figures.push(M().newFigure(study, n, [study.measures[0].id])); pg.current = pg.figures.length - 1; if (pg.scope !== 'this') NS.share.look(pg, prev); }); }, null, N_('Add another figure to this project')),
        h('hr'),
        item(N_('Line up panel axes'), () => { ui.menu = false; change(() => { fig().layout.origin = 'common'; }); }, null, N_('Align the X and Y axes of multi-panel figures to a shared 0, 0 origin')),
        toggle(N_('Show alignment grid'), ui.grid, () => { ui.grid = !ui.grid; render(); }, N_('Overlay faint dashed layout guides on multi-panel figures')),
        toggle(N_('Keep axes aligned'), fig().layout.lockOrigin === true, () => change(() => { const L = fig().layout; L.lockOrigin = !L.lockOrigin; if (L.lockOrigin) L.origin = 'common'; }), N_('Lock multi-panel axes so they stay aligned when resizing')),
        h('hr'),
        item(N_('Reset figure\u2026'), () => { ui.menu = false; ui.reset = { sure: false }; render(); }, 'dng', N_('Restore this figure to its original default settings')));
      return m;
    }
    function moveFig(by) {
      const at = page.current, to = at + by;
      if (to < 0 || to >= page.figures.length) return;
      change(pg => {
        const [f] = pg.figures.splice(at, 1);
        pg.figures.splice(to, 0, f); pg.current = to;
        pg.figures.forEach((g, i) => { const k = pg.figures.length; for (let n = 1; n <= k; n++) if (g.name === tr('Figure {n}', { n })) { g.name = tr('Figure {n}', { n: i + 1 }); break; } });
      });
    }
    function tightWidth(r) {
      if (!r || !r.ok || !Array.isArray(r.items) || r.items.length !== 1) return r ? r.w : 89;
      const it = r.items[0];
      if (!it || !it.ok || !Number.isFinite(it.x) || !Number.isFinite(it.w)) return r.w;
      const right = Math.ceil(it.x + it.w + 2);
      return right > 10 && right < r.w ? right : r.w;
    }
    function cropSvgWidth(svg, oldW, newW) {
      if (!svg || !(newW > 10) || !(newW < oldW - 2)) return svg;
      const pt = +(newW * 72 / 25.4).toFixed(2);
      return svg
        .replace(/(<svg\b[^>]*?\bwidth=")[^"]*(")/i, '$1' + newW + 'mm$2')
        .replace(/(<svg\b[^>]*?\bviewBox="0 0 )[\d.]+( [\d.]+")/i, '$1' + pt + '$2');
    }
    function captionNode(r) {
      if (!r.ok || fig().caption.show === false) return null;
      const p = h('p', { class: 'cap' });
      const tw = tightWidth(r);
      const capW = Math.min(r.w, Math.max(tw + 12, 55));
      p.style.width = len(capW, ui.zoom);
      /* the title after "Figure 1. " can be edited (double-click); every other piece is the analysis's own (locked) */
      const pre = String(fig().name || '') + '. ', first = r.caption[0], edited = r.caption.some(c => c.edit === 'title');
      if (!edited && first && first.bold && first.text.startsWith(pre)) {
        p.appendChild(h('b', null, pre, h('span', { class: 'ct' }, first.text.slice(pre.length))));
        r.caption.slice(1).forEach(c => p.appendChild(h('span', { class: 'lk' }, piece(c))));
        return p;
      }
      let ct = null;
      r.caption.forEach((c, i) => {
        const n = piece(c);
        if (c.edit === 'title') { if (!ct) { ct = h('span', { class: 'ct' }); p.appendChild(ct); } ct.appendChild(n); }
        else p.appendChild(i === 0 ? n : h('span', { class: 'lk' }, n));
      });
      return p;
    }
    /* one caption piece as nodes: bold, italic, underline, super and subscript as elements, colour and size by the CSSOM */
    function piece(c) {
      let n = document.createTextNode(c.text);
      for (const [k, tag] of [['bold', 'b'], ['italic', 'i'], ['underline', 'u'], ['sup', 'sup'], ['sub', 'sub']]) if (c[k]) { const w = h(tag); w.appendChild(n); n = w; }
      if ((c.colour && /^#[0-9a-f]{6}$/i.test(c.colour)) || c.size > 0) { const s = h('span'); if (c.colour) s.style.color = c.colour; if (c.size > 0) s.style.fontSize = (c.size / 10) + 'em'; s.appendChild(n); n = s; }
      return n;
    }
    function centre() {
      const sheet = ui.view !== 'screen' && NS.sheets;
      const r = last = M().draw(sheet ? NS.sheets.figureFor(api) : fig(), study, F());
      const c = h('div', { class: 'centre' }, topBar());
      if (ui.toast) {
        c.appendChild(h('div', { class: 'toast-ok', role: 'status' }, icon('check'), h('span', null, ui.toast),
          h('button', { type: 'button', class: 'toast-x', 'aria-label': tr('Dismiss'), onclick: () => { ui.toast = null; if (toastTimer) { clearTimeout(toastTimer); toastTimer = 0; } render(); } }, '\u00d7')));
      }
      if (ui.pick && ui.view === 'screen') {
        const pickWord = ui.pick === 'label' ? tr('Click any point on the graph to label it.') : ui.pick === 'ring' ? tr('Click points on the graph to add or remove a ring.') : ui.pick === 'hidden' ? tr('Click points on the graph to hide or show them.') : tr('Click two points on the graph to connect them.');
        c.appendChild(h('div', { class: 'pickbar', role: 'status' }, h('span', null, pickWord), h('button', { type: 'button', class: 'btn pri', onclick: endMode }, tr('Done'))));
      }
      if (sheet) c.appendChild(NS.sheets.node(api, r, figureNode));
      else {
        c.appendChild(h('div', { class: 'stage' }, figureNode(r)));
        const cap = captionNode(r);
        if (cap) {
          cap.addEventListener('click', e => { if (ui.editing || ui.pick) return; pickPart({ panel: 0, kind: 'caption' }); });
          cap.addEventListener('dblclick', e => { if (ui.editing || ui.pick) return; e.preventDefault(); if (e.target.closest('.ct')) { pickPart({ panel: 0, kind: 'caption' }, true); render(); startEdit({ panel: 0, kind: 'caption' }); } else { ui.info = tr(FROM_ANALYSIS); render(); } });
          c.appendChild(cap);
        }
      }
      /* the measure columns of the sheet that are not drawn, each named with its reason */
      const sk = Array.isArray(study.skipped) ? study.skipped : [];
      const lf = Array.isArray(study.lefts) ? study.lefts : [];
      if (sk.length || lf.length) c.appendChild(h('div', { class: 'skips', role: 'status' }, sk.map(k => h('p', null, whyNot(k))), lf.map(k => h('p', null, leftLine(k)))));
      if (ui.menu) c.appendChild(menuNode());
      return c;
    }

    /* ---------- the right panel: clean desktop Format Graph layout ---------- */
    function actsMenu() {
      const mItem = (words, fn, disabled) => h('button', { type: 'button', role: 'menuitem', disabled: disabled ? true : null, onclick: () => { ui.acts = false; fn(); } }, tr(words));
      return h('div', { class: 'actmenu', role: 'menu' },
        mItem(N_('Copy formatting'), copyFormat),
        mItem(N_('Paste formatting'), pasteFormat, !ui.clip),
        h('hr'),
        mItem(N_('Duplicate figure'), duplicate),
        mItem(ui.table ? N_('Hide data table') : N_('Show data table'), () => { ui.table = !ui.table; render(); }));
    }
    function card() {
      const tbar = h('div', { class: 'tbar' },
        h('button', { type: 'button', class: 'tb-btn act' + (ui.acts ? ' on' : ''), 'aria-haspopup': 'menu', 'aria-expanded': ui.acts ? 'true' : 'false', onclick: () => { ui.acts = !ui.acts; ui.looks = false; ui.dl = false; render(); } },
          h('span', null, tr('Actions'), icon('chevron-down'))),
        h('button', { type: 'button', class: 'tb-btn lk' + (ui.looks ? ' on' : ''), 'aria-haspopup': 'menu', 'aria-expanded': ui.looks ? 'true' : 'false', onclick: () => { ui.looks = !ui.looks; ui.acts = false; ui.dl = false; ui.lookGone = null; render(); } },
          h('span', null, tr('Styles'), icon('chevron-down'))),
        h('button', { type: 'button', class: 'tb-btn dl' + (ui.dl ? ' on' : ''), 'aria-haspopup': 'menu', 'aria-expanded': ui.dl ? 'true' : 'false', disabled: canExport() ? null : true, onclick: () => { ui.dl = !ui.dl; ui.acts = false; ui.looks = false; render(); } },
          icon('download', 'i'), h('span', null, tr('Export'), icon('chevron-down'))),
        ui.acts ? actsMenu() : null, ui.dl ? downloadMenu() : null, ui.looks ? looksMenu() : null);
      const tabs = h('div', { class: 'tabs', role: 'tablist' }, TABS.map(([k, w]) => h('button', { type: 'button', role: 'tab', class: ui.tab === k && !ui.table ? 'on' : '', 'aria-selected': ui.tab === k && !ui.table ? 'true' : 'false', onclick: () => { ui.tab = k; ui.table = false; ui.el = null; ui.hl = null; render(); } }, tr(w))));   /* a tab chosen: the whole figure again (a part picked on it is let go) */
      const form = h('div', { class: 'form' }, ui.table ? tableNode() : (NS.tabs && NS.tabs[ui.tab] ? NS.tabs[ui.tab](api) : []));
      const foot = h('div', { class: 'foot' },
        h('button', { type: 'button', class: 'btn', disabled: hist.canUndo ? null : true, onclick: () => undoStep(hist.undo(), 'was') }, icon('undo'), tr('Undo')),
        h('button', { type: 'button', class: 'btn', disabled: hist.canRedo ? null : true, onclick: () => undoStep(hist.redo(), 'now') }, icon('redo'), tr('Redo')),
        /* the one Done of the page (Daniel, 4 Dec 2026): ends picking on the graph, wherever it was started; Esc and a click elsewhere do the same */
        ui.pick ? h('button', { type: 'button', class: 'btn done', onclick: endMode }, tr('Done')) : null);
      const note = ui.note ? h('div', { class: 'stat', role: 'status' }, icon('warning'), ui.note) : ui.done ? h('div', { class: 'stat ok', role: 'status' }, icon('check'), ui.done) : ui.info ? h('div', { class: 'stat info', role: 'status' }, ui.info) : null;
      ui.done = null;
      return h('div', { class: 'rp' }, h('div', { class: 'card' }, tbar, tabs, form, note, foot));
    }

    /* Download: every file is written by the figures module (figures/export.js) from the figure as this view draws it
       (Screen, A4 page or Publication width); nothing is scaled and nothing leaves the computer. */
    const KINDS = [['png', 300, N_('PNG, 300 dpi')], ['png', 600, N_('PNG, 600 dpi')], ['svg', null, N_('SVG')], ['pdf', null, N_('PDF')], ['eps', null, N_('EPS')], ['tiff', 600, N_('TIFF, 600 dpi')], ['docx', null, N_('Word')]];
    const canExport = () => typeof (F() && F().export) === 'function';
    /* the export fonts the page carries (window.TALLY_FIGURE_FONTS, base64 of zlib), handed to figures/export.js once */
    function fonts() {
      const FF = root.TALLY_FIGURE_FONTS, ex = F().export;
      if (ex.fonts || !FF || typeof FF !== 'object') return;
      ex.fonts = {};
      for (const k of Object.keys(FF)) { const bin = atob(FF[k].z), b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); ex.fonts[k] = { deflated: b, length: FF[k].length }; }
    }
    function downloadMenu() {
      return h('div', { class: 'dlmenu', role: 'menu' }, KINDS.map(([format, dpi, words]) => h('button', { type: 'button', role: 'menuitem', onclick: () => downloadAs(format, dpi) }, tr(words))));
    }
    const fileName = ext => (fig().name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'figure') + (ui.view === 'screen' ? '' : '-' + ui.view) + '.' + ext;
    function save(blob, name) {
      if (host && typeof host.save === 'function') {
        return Promise.resolve().then(() => host.save(blob, name)).then(res => {
          if (res === false || (res && res.cancelled)) return { ok: false, cancelled: true };
          if (res && res.ok === false) return { ok: false, message: res.message || '' };
          return { ok: true, mode: 'host' };
        });
      }
      const u = URL.createObjectURL(blob), a = h('a', { href: u, download: name });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
      return Promise.resolve({ ok: true, mode: 'browser' });
    }
    function downloadAs(format, dpi) {
      ui.dl = false;
      ui.note = null;
      if (!last || !last.ok || !canExport()) return render();
      const name = fileName(format);
      fonts();
      const tw = ui.view === 'screen' ? tightWidth(last) : last.w;
      const expSvg = tw < last.w - 4 ? cropSvgWidth(last.svg, last.w, tw) : last.svg;
      const expW = tw < last.w - 4 ? tw : last.w;
      const dpiTag = dpi ? ' (' + dpi + ' dpi)' : '';
      F().export({ svg: expSvg, wMm: expW, hMm: last.h, title: fig().name }, { format, dpi: dpi || undefined }).then(
        b => save(b, name).then(res => {
          const extra = b.notes && b.notes.length ? ' ' + b.notes.join(' ') : '';
          if (res && res.cancelled) { ui.done = null; ui.note = null; ui.info = tr('Export cancelled.'); }
          else if (!res || !res.ok) { ui.done = null; ui.note = (res && res.message) || tr('That file could not be saved.'); }
          else {
            ui.note = null;
            const msg = (res.mode === 'host' ? tr('Saved {name}', { name }) : tr('Download started: {name}', { name })) + dpiTag + extra;
            ui.done = msg;
            flashToast(msg);
          }
          render();
        }, () => { ui.done = null; ui.note = tr('That file could not be saved.'); render(); }),
        e => { ui.done = null; ui.note = e && e.plain ? e.message : tr('That file could not be made.'); render(); });
      render();
    }
    /* Looks (Daniel, 28 Nov 2026): save the figure's look under a name, lay a saved look on this figure (any graph
       type), send one to a colleague as a small file, or take one in. Kept in this browser (looks.js). */
    const LOOK_WHY = { name: N_('A look needs a name of up to 60 characters, without < or >.'), storage: N_('This browser would not keep the look.') };
    const looksStore = () => { try { return NS.looks.store(root.localStorage); } catch (e) { return null; } };
    function looksMenu() {
      const st = looksStore(), list = st ? st.list() : [];
      const nameBox = h('input', { type: 'text', class: 'box tx lk-in', maxlength: '60', placeholder: tr('Style name (e.g. Nature 2-col)\u2026'), 'aria-label': tr('Look name'), value: ui.lookName || '', oninput: e => { ui.lookName = e.target.value; } });
      const saveIt = () => {
        const name = (ui.lookName || '').trim(), mine = NS.looks.of(fig(), ui.panel, name || 'x'), r = st && mine.ok ? st.save(name, mine.look) : { ok: false, reason: st ? mine.reason : 'storage' };
        if (r.ok) { ui.done = tr('Saved the look {name}', { name: r.look.name }); ui.note = null; ui.lookName = ''; } else ui.note = tr(LOOK_WHY[r.reason] || LOOK_WHY.name);
        render();
      };
      const bad = N_('That file is not a Tally look, so nothing changed.');
      const said = (ok, words) => { if (ok) { ui.done = words; ui.note = null; } else { ui.note = words; ui.done = null; } render(); };
      const file = h('input', { type: 'file', accept: '.json,application/json', class: 'hidden', 'aria-label': tr('Import a look'), onchange: e => {
        const box = e.target, f = box.files && box.files[0];
        box.value = '';   // the same file can be picked again
        if (!f) return;
        if (f.size > NS.looks.MAX_BYTES) return said(false, tr(bad));
        f.text().then(t => {
          const r = NS.looks.fromFile(t);
          if (!r.ok) return said(false, tr(bad));
          const k = st ? st.save(r.look.name, r.look) : { ok: false, reason: 'storage' };
          said(k.ok, k.ok ? tr('Added the look {name}', { name: k.look.name }) : tr(LOOK_WHY[k.reason] || LOOK_WHY.storage));
        }).catch(() => said(false, tr('That file could not be read, so nothing changed.')));
      } });
      /* Delete: the look goes at once, and one line offers it back (Undo) until the menu closes */
      const drop = l => { if (!st || !st.remove(l.name)) return said(false, tr(LOOK_WHY.storage)); ui.lookGone = l; ui.done = null; render(); };
      const back = () => { const l = ui.lookGone; ui.lookGone = null; const k = st ? st.save(l.name, l) : { ok: false, reason: 'storage' }; said(k.ok, k.ok ? tr('The look {name} is back', { name: l.name }) : tr(LOOK_WHY[k.reason] || LOOK_WHY.storage)); };
      return h('div', { class: 'lkmenu', role: 'menu' },
        h('div', { class: 'lkrow' }, nameBox, h('button', { type: 'button', class: 'btn', onclick: saveIt }, tr('Save this look'))),
        list.map(l => h('div', { class: 'lkrow' },
          h('button', { type: 'button', role: 'menuitem', class: 'lkname', onclick: () => { ui.looks = false; ui.lookGone = null; change(() => { NS.looks.apply(fig(), l); }); if (!ui.note) ui.done = tr('Used the look {name}', { name: l.name }); render(); } }, l.name),
          h('button', { type: 'button', class: 'ic', 'aria-label': tr('Export {name}', { name: l.name }), onclick: () => save(new Blob([NS.looks.toFile(l)], { type: 'application/json' }), (l.name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'look') + '.tally-look.json') }, icon('export')),
          h('button', { type: 'button', class: 'ic', 'aria-label': tr('Delete {name}', { name: l.name }), onclick: () => drop(l) }, icon('delete')))),
        ui.lookGone ? h('div', { class: 'lkrow gone', role: 'status' }, h('span', null, tr('Deleted {name}', { name: ui.lookGone.name })), h('button', { type: 'button', class: 'pk', onclick: back }, tr('Undo'))) : null,
        h('label', { class: 'lkrow imp' }, icon('import'), tr('Load saved style (.json)\u2026'), file));
    }
    /* Copy format: the look of the figure and of the panel picked (not its measure); Paste format lays it on the figure shown. */
    function copyFormat() { const p = NS.panelOf(api); ui.clip = M().clone({ style: fig().style || {}, letters: fig().letters, key: fig().key, d: Object.assign({}, p.d) }); render(); }
    function pasteFormat() {
      if (!ui.clip) return;
      const c = ui.clip;
      change(() => { const f = fig(); f.style = M().clone(c.style); f.letters = M().clone(c.letters); f.key = M().clone(c.key); for (const p of f.panels) p.d = Object.assign(M().clone(c.d), { graph: c.d.graph || 'dots' }); });
    }
    function duplicate() {
      let madeName = '';
      change(pg => { const copy = M().clone(fig()), n = pg.figures.length + 1; copy.id = 'f' + Date.now().toString(36); copy.name = tr('Figure {n}', { n }); madeName = copy.name; pg.figures.push(copy); pg.current = pg.figures.length - 1; });
      if (madeName) {
        const msg = tr('Duplicated as {name} (now editing {name}). All figures in this project are included in Word reports.', { name: madeName });
        ui.done = msg;
        flashToast(msg);
        render();
      }
    }
    /* Table: the numbers the figure shows, one row per group of each panel. */
    function tableNode() {
      if (!last || !last.ok) return [];
      const t = h('table', { class: 'nums' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'n'), h('th', null, tr('Mean')), h('th', null, tr('95% CI')))));
      const body = h('tbody');
      last.items.forEach((it, i) => {
        const m = study.measures.find(x => x.id === fig().panels[i].measure);
        // mean and 95% CI whatever the graph draws (a box shows quartiles): worked out by the figures module as for dots
        const one = it.ok && m ? F().make({ graph: 'dots', comparisons: 'none' }, { yTitle: m.name, groups: m.groups }) : null;
        if (!one || !one.ok || !Array.isArray(one.numbers)) return;
        it = { letter: it.letter, numbers: one.numbers };
        body.appendChild(h('tr', { class: 'sub' }, h('th', { colspan: '4' }, (it.letter ? it.letter + '  ' : '') + M().titleOf(m))));
        const f = v => (Math.abs(v) >= 100 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3));
        it.numbers.forEach((n, g) => body.appendChild(h('tr', null, h('th', null, m.groups[g].name), h('td', null, String(n.n)), h('td', null, f(n.at)), h('td', null, tr('{lo} to {hi}', { lo: f(n.lo), hi: f(n.hi) })))));
      });
      t.appendChild(body);
      return [t];
    }
    function onKey(e) {
      if (e.key === 'Escape' && ui.ask) { NS.unfitAnswer(api, false); return; }
      /* a note picked on the figure goes with Delete or Backspace, as any other text would */
      if ((e.key === 'Delete' || e.key === 'Backspace') && Number.isInteger(ui.noteSel) && !(e.target && e.target.closest && e.target.closest('input, textarea, select'))) { e.preventDefault(); NS.deleteNote(api, ui.noteSel); return; }
      if (e.key === 'Escape' && Number.isInteger(ui.noteSel)) { ui.noteSel = null; render(); return; }
      if (e.key === 'Escape' && (ui.el || ui.info) && !ui.editing && !(e.target && e.target.closest && e.target.closest('input, textarea, select'))) { ui.el = null; ui.hl = null; ui.sel = null; ui.info = null; render(); return; }
      if (e.key === 'Escape' && (ui.menu || ui.reset || ui.dl || ui.pick || ui.looks)) { ui.menu = false; ui.dl = false; ui.reset = null; ui.pick = null; ui.looks = false; ui.lookGone = null; render(); }
    }
    function endMode() { ui.pick = null; ui.linkA = null; render(); }
    function onAway(e) { if (ui.pick && wrap.isConnected && e.target.closest && !e.target.closest('.fig, .pk, .foot, .scrim, .prompt')) endMode(); }
    /* a press elsewhere lets a picked part go; on a button or box the page is not drawn again under the pointer (its click must still land: bug of 5 Dec) */
    function letGo(e) {
      const ctl = e.target.closest('button, input, select, label, [role="menuitem"]');
      ui.el = null; ui.hl = null; ui.info = null;
      if (ctl && !ui.sel) { wrap.querySelectorAll('.selbox').forEach(x => x.remove()); wrap.querySelectorAll('.rp .hl').forEach(x => x.classList.remove('hl')); return false; }
      ui.sel = null; render(); return true;
    }
    function onDown(e) { if (ui.el && !ui.editing && !e.target.closest('.fig, .cap, .rp, .tfb') && letGo(e)) return; if ((ui.menu && !e.target.closest('.menu, .more')) || (ui.acts && !e.target.closest('.actmenu, .act')) || (ui.dl && !e.target.closest('.dlmenu, .dl')) || (ui.looks && !e.target.closest('.lkmenu, .lk'))) { ui.menu = false; ui.acts = false; ui.dl = false; ui.looks = false; ui.lookGone = null; render(); } }
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onAway);
    wrap.addEventListener('mousedown', onDown);
    /* Ctrl + Mouse wheel zooms the figure canvas smoothly instead of crunching the whole app UI (Daniel, 13 Dec 2026) */
    wrap.addEventListener('wheel', e => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (!e.target.closest || !e.target.closest('.centre')) return;
      e.preventDefault();
      zoomStep(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    /* names: the host's way back to the one source (names.js), { title(col, text), group(col, value, text) }; absent (the example), a title stays with its figure */
    const host_ = o.names && typeof o.names.title === 'function' && typeof o.names.group === 'function' ? o.names : null;
    /* each name sent to the sheet is kept with the step that made it, so Undo writes the old name back (fault 6) */
    const titleNow = col => { const m = study.measures.find(x => x.col === col); return m ? M().titleOf(m) : col === study.groupCol ? study.xTitle || '' : ''; };
    const groupNow = value => { for (const m of study.measures) for (const g of m.groups || []) if (g.value === value) return g.name; return ''; };
    const names = host_ ? {
      title(col, text) { const was = titleNow(col); if (was && was !== text) hist.tag({ kind: 'title', col, was, now: text }); host_.title(col, text); },
      group(col, value, text) { const was = groupNow(value); if (was && was !== text) hist.tag({ kind: 'group', col, value, was, now: text }); host_.group(col, value, text); },
    } : null;
    /* an undo or redo: the figure's record back, and a name in the sheet written back through the host (it draws the page again) */
    function undoStep(r, which) {
      if (!r) return;
      touched();
      const n = r.name;
      if (n && host_) { if (n.kind === 'title') host_.title(n.col, n[which]); else if (n.kind === 'group') host_.group(n.col, n.value, n[which]); }
      render();
    }
    /* Hover or focus on a graph in the picker draws the figure with it, in place, without changing anything (TF-G-1;
       Daniel 4 Dec 2026: "Hovering a graph previews it live"); null draws the figure as it is. Only the figure is
       redrawn, so the picker keeps its focus. */
    function preview(id) {
      if (ui.previewing === id) return;
      ui.previewing = id;
      const stage = wrap.querySelector('.stage');
      if (!stage || ui.view !== 'screen') return;
      let f = fig();
      if (id && NS.graphTable) { f = M().clone(f); const i = Math.min(ui.panel || 0, f.panels.length - 1); f.panels[i].d = NS.graphTable.apply(f.panels[i].d, id); }
      const r = M().draw(f, study, F());
      if (id && !r.ok) return;
      stage.replaceChildren(figureNode(id ? r : last));
      stage.classList.toggle('pv', !!id);
    }
    function previewFn(mutate) {
      const stage = wrap.querySelector('.stage');
      if (!stage || ui.view !== 'screen') return;
      const f = M().clone(fig());
      if (typeof mutate === 'function') mutate(f);
      const r = M().draw(f, study, F());
      if (!r.ok) return;
      stage.replaceChildren(figureNode(r));
    }
    const explore = o.explore && typeof o.explore === 'object' ? o.explore : null;
    const api = { h, icon, tr, page, fig, ui, study, change, render: () => render(), last: () => last, len, F, M, host, names, explore, preview, previewFn };

    /* Reset figure: clear confirmation dialog that immediately restores default figure look, layout, zoom, view, and selection */
    function doResetFigure() {
      hist.reset(study);
      ui.view = 'screen';
      ui.grid = false;
      ui.table = false;
      ui.sel = null;
      ui.point = null;
      ui.el = null;
      ui.hl = null;
      ui.noteSel = null;
      ui.menu = false;
      ui.reset = null;
      ui.info = tr('Figure reset to default settings.');
      touched();
      render();
      fitStep();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fitStep);
    }
    function resetNode() {
      const name = fig().name;
      const go = h('button', { type: 'button', class: 'btn dng', id: 'tfp-reset-go', onclick: doResetFigure }, tr('Reset figure'));
      return h('div', { class: 'scrim', onclick: e => { if (e.target === e.currentTarget) { ui.reset = null; render(); } } },
        h('div', { class: 'dlg', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'tfp-reset-h' },
          h('h3', { id: 'tfp-reset-h' }, tr('Reset {name}?', { name })),
          h('p', null, tr('Every setting of this figure (graph style, colours, axes, labels, and zoom) goes back to the default.')),
          h('div', { class: 'acts' },
            h('button', { type: 'button', class: 'btn', onclick: () => { ui.reset = null; render(); } }, tr('Cancel')),
            go)));
    }
    /* TF-G-4: the one question before a graph that does not fit these data (in the same place as Reset) */
    function askNode() {
      const a = ui.ask, name = tr(NS.graphTable.CHOICES[a.id].name);
      return h('div', { class: 'scrim' }, h('div', { class: 'dlg', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'tfp-ask-h', 'aria-describedby': 'tfp-ask-p' },
        h('h3', { id: 'tfp-ask-h' }, tr('{graph}: this graph does not fit these data', { graph: name })),
        h('p', { id: 'tfp-ask-p' }, tr(a.why) + ' ' + tr('Use it anyway? A note saying so goes on the figure.')),
        h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn', id: 'tfp-keep', onclick: () => NS.unfitAnswer(api, false) }, tr('Keep the current graph')),
          h('button', { type: 'button', class: 'btn', onclick: () => NS.unfitAnswer(api, true) }, tr('Use it anyway')))));
    }
    let lastTab = ui.tab;
    function render() {
      /* preserve right-panel and canvas scroll positions so clicking any control never jumps back to the top */
      const prevForm = wrap.querySelector('.rp .form');
      const keepFormScroll = prevForm && lastTab === ui.tab ? prevForm.scrollTop : 0;
      const prevCentre = wrap.querySelector('.centre');
      const keepCentreTop = prevCentre ? prevCentre.scrollTop : 0;
      const keepCentreLeft = prevCentre ? prevCentre.scrollLeft : 0;
      lastTab = ui.tab;
      if (ui.editing && root.TallyFormatBar) root.TallyFormatBar.hide();
      ui.editing = false;
      ui.previewing = null;
      wrap.textContent = '';
      wrap.appendChild(centre());
      wrap.appendChild(card());
      const nextForm = wrap.querySelector('.rp .form');
      if (nextForm && keepFormScroll > 0) nextForm.scrollTop = keepFormScroll;
      const nextCentre = wrap.querySelector('.centre');
      if (nextCentre) { nextCentre.scrollTop = keepCentreTop; nextCentre.scrollLeft = keepCentreLeft; }
      if (ui.ask && NS.graphTable && NS.graphTable.CHOICES[ui.ask.id]) { wrap.appendChild(askNode()); const k = wrap.querySelector('#tfp-keep'); if (k) k.focus(); }
      if (ui.reset) { wrap.appendChild(resetNode()); const c = wrap.querySelector('#tfp-reset-go'); if (c && document.activeElement === document.body) c.focus(); }
      if (ui.el && !(last && last.ok && (ui.el.kind === 'caption' || (last.items[ui.el.panel] && last.items[ui.el.panel].ok)))) { ui.el = null; ui.hl = null; }
      marked();
    }
    /* Start-up state for the design check (#view=a4&tab=axes&menu): read once, never written back. */
    if (o.start && typeof o.start === 'object') {
      const allowed = { view: VIEWS.map(v => v[0]), tab: TABS.map(t => t[0]).concat(Object.keys(NS.TAB_OLD)), axis: ['x', 'y'] };
      for (const k of Object.keys(allowed)) if (allowed[k].includes(o.start[k])) ui[k] = k === 'tab' ? tabOf(o.start[k]) : o.start[k];
      // design-check examples, the states the round 20 pictures show (a fresh page only)
      if (o.start.demo === 'break' && !o.state) Object.assign(page.figures[0].panels[1].d, { yAxis: { from: 0, to: 2 }, yBreak: { on: true, from: 0.2, to: 1.5, gap: 3, style: 'slash' } });
      if (o.start.demo === 'panels' && !o.state) { const f = page.figures[0]; f.panels.push({ measure: study.measures[2].id, d: { graph: 'dots' } }); f.layout.rows = 2; f.layout.cols = 2; ui.grid = true; }
      // the figure menu's released stills (menu-design-2026-11-20): 01 two groups picked, 04 a labelled ringed point,
      // 05 the key below, 08 a line between points, 11 reference lines; looks: the Looks menu open
      const P0 = page.figures[0].panels[0].d, dm = o.start.demo;
      if (!o.state && dm === 'points') ui.sel = { panel: 0, groups: [0, 1] };
      if (!o.state && dm === 'label') Object.assign(P0, { marks: { groups: { 0: { alpha: 0.5 }, 1: { alpha: 0.5 }, 2: { alpha: 0.5 } }, points: { '2:3': { ring: true } } }, labels: { '2:3': 'Larva 7' } });
      if (!o.state && dm === 'legend') { page.figures[0].key.show = true; }
      if (!o.state && dm === 'lines') { P0.links = [{ a: '0:0', b: '2:1', style: 'solid', arrow: 'end', width: 1.5 }, { a: '1:4', b: '2:5', style: 'dashed', colour: '#cc79a7', label: 'Lowest' }]; ui.pick = 'link'; ui.linkA = { panel: 0, key: '1:2' }; }
      if (!o.state && dm === 'refs') P0.refs = { average: { on: true, style: 'solid', width: 1 }, value: { on: true, at: 16, label: 'Target', style: 'dashed', colour: '#cc79a7', width: 1.25 } };
      if (dm === 'looks') ui.looks = true;
      if (Number.isFinite(+o.start.zoom) && ZOOMS.includes(+o.start.zoom)) ui.zoom = +o.start.zoom;
      ui.menu = o.start.menu === true;
      if (o.start.reset === true) ui.reset = { sure: false };
      if (/^[0-7]$/.test(String(o.start.panel))) ui.panel = +o.start.panel;
    }
    render();
    if (!(o.start && ZOOMS.includes(+o.start.zoom))) fitStep();
    const ctrl = {
      unmount() { if (NS.active === ctrl) NS.active = null; document.removeEventListener('keydown', onKey); wrap.remove(); },
      get state() { return M().clone(page); },
      ui, api,
      actions: {
        setView(v) { if (VIEWS.some(x => x[0] === v)) switchView(v); },
        toggleTable() { ui.table = !ui.table; render(); },
        newFigure() { change(pg => { const n = pg.figures.length + 1, prev = pg.current; pg.figures.push(M().newFigure(study, n, [study.measures[0].id])); pg.current = pg.figures.length - 1; if (pg.scope !== 'this') NS.share.look(pg, prev); }); },
        duplicate() { duplicate(); },
        resetFigure() { ui.reset = { sure: false }; render(); },
        downloadAs(format, dpi) { downloadAs(format, dpi); },
        undo() { if (hist.canUndo) undoStep(hist.undo(), 'was'); },
        redo() { if (hist.canRedo) undoStep(hist.redo(), 'now'); },
        canUndo: () => hist.canUndo,
        canRedo: () => hist.canRedo,
        isScatter: () => !!(study && study.relate),
        isFigureOnly: () => !!(study && study.figureOnly === true),
        focusExplore() {
          ui.tab = 'graph'; ui.table = false; render();
          const box = wrap.querySelector('#tfp-explore-box');
          if (box) {
            box.open = true;
            if (box.scrollIntoView) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            box.classList.remove('pulse');
            void box.offsetWidth;
            box.classList.add('pulse');
          }
        },
        swapXY() {
          if (!study || !study.relate) return;
          change(() => {
            const p0 = fig().panels[Math.min(ui.panel || 0, fig().panels.length - 1)];
            if (!p0) return;
            const rel = study.relate;
            const rr = NS.xy && NS.xy.resolveRelate ? NS.xy.resolveRelate(p0.d, rel) : null;
            if (rr && Array.isArray(rel.numChoices) && rel.numChoices.length >= 2) {
              p0.d.xCol = rr.yCol; p0.d.yCol = rr.xCol; p0.d.swapXY = false;
            } else {
              p0.d.swapXY = !p0.d.swapXY;
            }
          });
        },
        viewNow: () => ui.view,
        tableOn: () => !!ui.table,
      },
      carry() { return { ui: { view: ui.view, tab: ui.tab, axis: ui.axis, zoom: ui.zoom, panel: ui.panel, grid: ui.grid, table: ui.table }, hist: hist.saved() }; },
    };
    NS.active = ctrl;
    return ctrl;
  }
  NS.mount = mount;
  NS.words = { whyLines, whyNot, leftLine };
})(typeof window !== 'undefined' ? window : globalThis);
