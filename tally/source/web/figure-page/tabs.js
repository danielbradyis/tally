/* Tally figure page, the right panel's tabs (round 20 designs). Each tab is a function (api) -> [elements]; api is
   what figure-page.js hands over: h, tr, fig(), ui, study, change(fn), render(). A change to one panel goes to the
   panel picked (ui.panel, set by clicking a panel); a change to the look of every panel goes to the figure's style,
   so all panels keep one style. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (text, vars) => root.TALLY_T.tr(text, vars), N_ = root.TALLY_T.N_ || (text => text);   // tr looked up on each use (a new language applies at once); N_ marks words made at load
  const NS = root.TallyFigurePage = root.TallyFigurePage || {};
  const GRAPHS = [['dots', N_('Dots')], ['box', N_('Box and dots')], ['violin', N_('Violin and dots')], ['bardots', N_('Bar and dots')]];
  const SHAPES = [['circle', N_('Circle')], ['square', N_('Square')], ['triangle', N_('Triangle')], ['diamond', N_('Diamond')], ['plus', N_('Plus')], ['cross', N_('Cross')], ['star', N_('Star')]];
  const INTERVAL_SHAPES = [['bracket', N_('Bracket')], ['caps', N_('Caps')], ['slim', N_('Line')], ['gap', N_('Gap')]];
  const SPREADS = [['swarm', N_('Side by side')], ['jitter', N_('Scattered')], ['none', N_('In a line')], ['ties', N_('Ties only')]];   // the module's points.spread
  const PLACES = [['beside', N_('Beside the dots')], ['over', N_('Over the dots')], ['behind', N_('Behind the dots')]];

  /* ---------- controls ---------- */
  const C = {
    row(api, words, value, cls) { return api.h('div', { class: 'r' + (cls ? ' ' + cls : ''), 'data-row': Array.isArray(words) ? words[0] : words || null }, api.h('span', { class: 'l' }, Array.isArray(words) ? tr(words[0], words[1]) : tr(words)), api.h('div', { class: 'v' }, value)); },   // words: a key, or [key, vars]
    head(api, words) { return api.h('div', { class: 'grp' }, tr(words)); },
    why(api, words, vars) { return api.h('div', { class: 'r why' }, tr(words, vars)); },
    select(api, options, value, set, label) {
      /* an option may carry a third part, its full words as a tooltip (a long journal name shown short, 5 Dec 2026); the box's tooltip is the chosen one's */
      const on = options.find(o => o[0] === value);
      const s = api.h('select', { class: 'box', 'aria-label': label ? tr(label) : null, title: on && on[2] ? on[2] : null, onchange: e => set(e.target.value) }, options.map(([k, w, full]) => api.h('option', { value: k, selected: k === value ? true : null, title: full || null }, tr(w))));
      return s;
    },
    /* a number box with its unit; a wrong entry is not taken (the box goes back to the value) */
    num(api, value, unit, o, set, label) {
      const i = api.h('input', { type: 'number', value: value === null || value === undefined ? '' : String(value), step: o.step || 'any', min: o.min, max: o.max, inputmode: 'decimal', 'aria-label': label ? tr(label) : null,
        onchange: e => { const v = e.target.value === '' && o.empty ? null : Number(e.target.value); if (v === null || (Number.isFinite(v) && (o.min === undefined || v >= o.min) && (o.max === undefined || v <= o.max))) set(v); else api.render(); } });
      return api.h('label', { class: 'num' }, i, unit ? api.h('span', { class: 'u' }, unit) : null);
    },
    /* a slider with its number box: live-previews the figure immediately while dragging and commits on release */
    slider(api, value, unit, o, set, label, liveMutate) {
      const box = C.num(api, value, unit, o, set, label + ' (' + (unit || '') + ')');
      const num = box.kids ? box.kids[0] : box.firstChild;
      const r = api.h('input', { type: 'range', class: 'sl', value: String(value), step: o.step || 1, min: o.min, max: o.max, 'aria-label': tr(label),
        oninput: e => { const v = Number(e.target.value); if (num) num.value = e.target.value; if (liveMutate && api.previewFn && Number.isFinite(v)) api.previewFn(f => liveMutate(f, v)); },
        onchange: e => set(Number(e.target.value)) });
      return [r, box];
    },
    seg(api, options, value, set) { return api.h('span', { class: 'sg', role: 'group' }, options.map(([k, w]) => api.h('button', { type: 'button', class: k === value ? 'on' : '', 'aria-pressed': k === value ? 'true' : 'false', onclick: () => set(k) }, tr(w)))); },
    /* a line of text (titles, labels): taken when the box is left or Enter is pressed; empty gives back the default */
    text(api, value, set, label) { const i = api.h('input', { type: 'text', class: 'box tx', value: value || '', maxlength: '120', 'aria-label': tr(label), onchange: e => set(e.target.value.replace(/[\u0000-\u001f\u007f]/g, '').trim()) }); if (root.TallyFormatBar && root.document && i.nodeType === 1) root.TallyFormatBar.input(i); return i; },   /* the format bar on a selection: real super and subscript characters, symbols (Part B) */
    toggle(api, on, set, label, off) { return api.h('button', { type: 'button', role: 'switch', class: 'tg' + (on ? ' on' : ''), 'aria-checked': on ? 'true' : 'false', 'aria-label': tr(label), disabled: off ? true : null, onclick: () => set(!on) }, api.h('i')); },
  };

  const decimalsOf = step => { for (let k = 0; k <= 6; k++) if (Math.abs(Math.round(step * 10 ** k) - step * 10 ** k) < 1e-9 * 10 ** k) return k; return 6; };
  const panelOf = api => { const f = api.fig(); return f.panels[Math.min(api.ui.panel || 0, f.panels.length - 1)]; };
  const styleOf = api => api.fig().style || {};
  const setStyle = (api, k, v) => api.change(() => { const f = api.fig(); f.style = Object.assign({}, f.style, { [k]: v }); });
  /* Welch brackets can be drawn: the planned test is Welch's, and the readings are not joined (page-model draw) */
  const canBracket = (study, d) => NS.model.bracketsAllowed(study) && d.graph !== 'pairs' && !(d.graph === 'dots' && d.unitLines === true);
  const setD = (api, fn) => api.change(() => { const p = panelOf(api); fn(p.d); });
  /* a title or a group's name typed here goes back to the one source (names.js, through the page's host): the sheet's
     title row, or the group's name beside its value, so every page and the report show it (Daniel, 1 Dec 2026: "The user
     is not meant to type the same information in screen after screen"). The page is then drawn again from the sheet.
     Without such a host (the example), it stays with this figure as before. */
  const back = (api, col) => (api.names && Number.isInteger(col) && col >= 0 ? api.names : null);
  /* The words a person can edit on the figure itself (Part B, must-have 3: double-click text to edit in place) and in the
     boxes of the tabs: one way in for both. get -> the words drawn now; set(text, runs): text into the one source (the
     sheet, through the host) as the box does, and the formatting (runs, or null) kept with the panel (d.rich) or the
     caption (fig.caption.title). A title or name left empty gives back the default, as the box does. */
  const R = () => root.TallyFigures && root.TallyFigures.rich;
  const setRich = (d, key, runs, g) => {
    const r = Object.assign({}, d.rich);
    if (g !== undefined) { const gs = Object.assign({}, r.groups); if (runs) gs[g] = runs; else delete gs[g]; if (Object.keys(gs).length) r.groups = gs; else delete r.groups; }
    else if (runs) r[key] = runs; else delete r[key];
    if (Object.keys(r).length) d.rich = r; else delete d.rich;
  };
  const kept = (api, runs, text) => { const c = runs && R() ? R().squash(R().clean(runs) || []) : null; return c && R().formatted(c) && R().plain(c) === String(text).replace(/\s+/g, ' ').trim() ? c : null; };   /* runs tidied as the words are (review fix 6) */
  const TEXTS = {
    'y-title': {
      get(api) { const p = panelOf(api), d = p.d, m = api.study.measures.find(x => x.id === p.measure); return typeof (d.titles || {}).y === 'string' ? d.titles.y : m ? NS.model.titleOf(m) : ''; },
      set(api, v, runs) {
        const p = panelOf(api), m = api.study.measures.find(x => x.id === p.measure), B = (api.study && (api.study.timeCourse || api.study.relate)) ? null : back(api, m && m.col), was = TEXTS['y-title'].get(api), rr = kept(api, runs, v);
        setD(api, x => { x.titles = Object.assign({}, x.titles, { y: v || null }); if (!v || B) delete x.titles.y; setRich(x, 'y-title', v ? rr : null); });
        if (B && v && v !== was) B.title(m.col, v);   /* "Body weight (g)": the measure's title in the sheet, its unit read from the brackets */
      },
    },
    'x-title': {
      get(api) { const d = panelOf(api).d; return typeof (d.titles || {}).x === 'string' ? d.titles.x : api.study.xTitle || ''; },
      set(api, v, runs) {
        const B = (api.study && (api.study.timeCourse || api.study.relate)) ? null : back(api, api.study.groupCol), was = TEXTS['x-title'].get(api), rr = kept(api, runs, v);
        if (!B) return setD(api, x => { x.titles = Object.assign({}, x.titles, { x: v || null }); setRich(x, 'x-title', v ? rr : null); });
        /* empty: no x title on this figure; a name: into the group column's title */
        setD(api, x => { x.titles = Object.assign({}, x.titles, { x: v ? null : '' }); setRich(x, 'x-title', v ? rr : null); });
        if (v && v !== was) B.title(api.study.groupCol, v);
      },
    },
    /* a group's name (g: its place in the measure's own list): into the sheet beside its value; without a host only its formatting is kept */
    group: {
      get(api, g) { const p = panelOf(api), m = api.study.measures.find(x => x.id === p.measure); return m && m.groups[g] ? m.groups[g].name : ''; },
      set(api, v, runs, g) {
        const p = panelOf(api), m = api.study.measures.find(x => x.id === p.measure), grp = m && m.groups[g]; if (!grp) return;
        const B = typeof grp.value === 'string' ? back(api, api.study.groupCol) : null, name = B && v ? v : grp.name, rr = kept(api, runs, name);
        setD(api, x => setRich(x, 'x-labels', rr, g));
        if (B && v && v !== grp.name) B.group(api.study.groupCol, grp.value, v);
      },
    },
    /* the caption's title (after "Figure 1. "); the rest of the caption is the analysis's own */
    caption: {
      get(api) { const t = api.fig().caption && api.fig().caption.title; return Array.isArray(t) ? R().plain(t) : null; },
      set(api, v, runs) {
        const c = v && runs ? R().clean(runs) : null, ok = c && !(api.F().model && api.F().model.looksLikeResult(R().plain(c)));
        api.change(() => { const f = api.fig(); f.caption = Object.assign({}, f.caption); if (ok) f.caption.title = c; else delete f.caption.title; });
        if (c && !ok) { api.ui.note = tr(N_('A label cannot read like a result: P values and stars come only from the tests Tally ran.')); api.render(); }
      },
    },
  };
  NS.texts = TEXTS;
  /* Data points (still 01): the groups a change goes to: those picked on the graph (ui.sel, this panel), else all.
     Each group's own look is kept in d.marks.groups["<group>"] (the figures module's marks), so a saved look carries it
     to any graph by group order. */
  /* the panel's groups in the order they stand on the graph (Axes & Labels, Group order), including split scatter / time-course series */
  const groupsOf = api => {
    const p = panelOf(api), m = api.study.measures.find(x => x.id === p.measure);
    const r = api.last && api.last(), it = r && r.ok && r.items ? r.items[Math.min(api.ui.panel || 0, r.items.length - 1)] : null;
    if (it && it.data && Array.isArray(it.data.series) && it.data.series.length > 1) {
      return it.data.series.map(s => ({ name: s.name || '' }));
    }
    if (api.study && api.study.relate && it && it.data && Array.isArray(it.data.groups) && it.data.groups.length) {
      return it.data.groups;
    }
    return m ? (NS.model && NS.model.ordered ? NS.model.ordered(m, p.d) : m.groups) : [];
  };
  const groupCount = api => groupsOf(api).length;
  const picked = api => { const s = api.ui.sel, n = groupCount(api); return s && s.panel === Math.min(api.ui.panel || 0, api.fig().panels.length - 1) ? s.groups.filter(g => g < n) : []; };
  const targets = api => { const t = picked(api); return t.length ? t : Array.from({ length: groupCount(api) }, (x, i) => i); };
  const markOf = api => { const d = panelOf(api).d, m = (d.marks && d.marks.groups) || {}; return Object.assign({}, m[targets(api)[0]]); };
  const setMarks = (api, fields) => setD(api, x => {
    x.marks = Object.assign({}, x.marks); x.marks.groups = Object.assign({}, x.marks.groups);
    for (const g of targets(api)) { const o = Object.assign({}, x.marks.groups[g], fields); for (const k of Object.keys(o)) if (o[k] === null) delete o[k]; x.marks.groups[g] = o; }
  });
  /* a group's dot in a chip: its own fill, else its colour on the graph */
  const dotOf = (api, g) => { const d = panelOf(api).d, m = d.marks && d.marks.groups && d.marks.groups[g], H = (api.F().make && api.F().make.HUES) || ['#0072b2'], e = api.h('i', { class: 'dot' }); e.style.background = m && /^#[0-9a-f]{6}$/i.test(m.fill) ? m.fill : H[g % H.length]; return e; };
  /* the eight Okabe-Ito colours in the figure's own order (figure.js HUES), then white */
  const COLOURS = [['#0072b2', N_('Blue')], ['#d55e00', N_('Vermilion')], ['#009e73', N_('Green')], ['#cc79a7', N_('Pink')], ['#e69f00', N_('Orange')], ['#56b4e9', N_('Sky blue')], ['#f0e442', N_('Yellow')], ['#000000', N_('Black')], ['#ffffff', N_('White')]];
  /* the swatches, then a full 40-colour + hex stay-open palette button (TallyPalette; Daniel, 13 Dec 2026) */
  const swatches = (api, value, set, label, liveMutate) => {
    const mine = typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null, custom = mine && !COLOURS.some(([c]) => c === mine);
    const openFull = e => {
      if (root.TallyPalette && root.TallyPalette.open) {
        root.TallyPalette.open(e.currentTarget, {
          key: 'fig-' + (label || 'col'),
          title: tr(label || 'Colour'),
          value: mine || '#0072b2',
          allowClear: false,
          onPick: hex => { if (hex) set(hex); },
        });
      }
    };
    const cust = root.TallyPalette && root.TallyPalette.open
      ? api.h('button', { type: 'button', class: 'cust' + (custom ? ' on' : ''), title: tr('More colours & hex code (stays open)'), 'aria-label': tr('More colours and hex code'), onclick: openFull })
      : (() => {
          const pick = api.h('input', { type: 'color', value: mine || '#808080', 'aria-label': tr(N_('Custom colour')),
            oninput: e => { if (liveMutate && api.previewFn && /^#[0-9a-f]{6}$/i.test(e.target.value)) { const col = e.target.value.toLowerCase(); cEl.style.background = col; api.previewFn(f => liveMutate(f, col)); } },
            onchange: e => { if (/^#[0-9a-f]{6}$/i.test(e.target.value)) set(e.target.value.toLowerCase()); } });
          const cEl = api.h('label', { class: 'cust' + (custom ? ' on' : ''), title: tr(N_('Custom colour')) }, pick);
          return cEl;
        })();
    if (custom) cust.style.background = mine;
    return api.h('span', { class: 'sw', role: 'group', 'aria-label': tr(label) }, COLOURS.map(([c, w]) => {
      const b = api.h('button', { type: 'button', class: c === mine ? 'on' : null, 'aria-pressed': c === mine ? 'true' : 'false', 'aria-label': tr(w), title: tr(w), onclick: () => set(c) });
      b.style.background = c; return b;
    }), cust);
  };
  // see-through in %, 0 solid: its own visible name, the unit in brackets (no unit repeated in the box)
  const pct = (api, alpha, set, label) => { const n = C.num(api, Math.round((1 - (Number.isFinite(alpha) ? alpha : 1)) * 100), '', { min: 0, max: 100, step: 1 }, v => set(Math.round((1 - v / 100) * 100) / 100), label); n.classList.add('pc'); return api.h('span', { class: 'see' }, n); };
  /* Pick on the graph: while on, a click on a point hides it from view (or rings it); a second click puts it back.
     A hidden point still counts in every number, and the caption says how many are hidden. */
  const pointMarks = api => { const d = panelOf(api).d; return (d.marks && d.marks.points) || {}; };
  const pickRow = (api, words, field) => {
    const on = api.ui.pick === field, n = Object.values(pointMarks(api)).filter(m => m && m[field] === true).length;
    return C.row(api, words, [api.h('button', { type: 'button', class: 'pk' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', 'aria-label': tr(words), onclick: () => { api.ui.pick = on ? null : field; api.render(); } }, tr(N_('Pick on the graph'))),
      api.h('span', { class: 'n0' }, n ? String(n) : tr('none'))]);
  };
  /* Make the same (still 06): the ticked panels take the graph type, points, colours, mark and group width of one panel;
     each keeps its own measure, axis and typed words. */
  const SAME = ['graph', 'points', 'interval', 'groupNames', 'comparisons'];
  function sameRows(api) {
    const f = api.fig(); if (f.panels.length < 2) return [];
    const L = i => String.fromCharCode(65 + i), from = Math.min(api.ui.sameFrom || 0, f.panels.length - 1);
    const ticked = api.ui.sameTo || {}, isOn = i => i !== from && ticked[i] !== false;
    const go = () => api.change(() => {
      const g = api.fig(), src = g.panels[from].d;
      g.panels.forEach((p, i) => {
        if (!isOn(i)) return;
        const d = p.d = Object.assign({}, p.d);
        for (const k of SAME) { if (src[k] === undefined) delete d[k]; else d[k] = JSON.parse(JSON.stringify(src[k])); }
        d.size = Object.assign({}, d.size, { groupWidth: (src.size || {}).groupWidth, h: (src.size || {}).h }); if (d.size.groupWidth === undefined) delete d.size.groupWidth; if (d.size.h === undefined) delete d.size.h;
        const groups = src.marks && src.marks.groups ? JSON.parse(JSON.stringify(src.marks.groups)) : null;
        d.marks = Object.assign({}, d.marks, { groups: groups || undefined }); if (!groups) delete d.marks.groups; if (!Object.keys(d.marks).length) delete d.marks;
      });
    });
    return [C.head(api, N_('Make the same')),
      C.row(api, N_('As panel'), C.seg(api, f.panels.map((x, i) => [String(i), L(i)]), String(from), k => { api.ui.sameFrom = +k; api.render(); })),
      C.row(api, N_('Panels'), [...f.panels.map((x, i) => i === from ? null : api.h('label', { class: 'ck' }, api.h('input', { type: 'checkbox', 'aria-label': tr('Panel {letter}', { letter: L(i) }), checked: isOn(i) ? true : null, onchange: e => { api.ui.sameTo = Object.assign({}, api.ui.sameTo, { [i]: e.target.checked }); } }), L(i))).filter(Boolean),
        api.h('button', { type: 'button', class: 'pk', onclick: go }, tr('Make the same'))])];
  }
  /* Reference lines (still 11): the average line, a line at a value the person types (with a word), the two lines of a
     normal range; each with its style, colour and thickness. Trend lines, bands, y = x, survival and two-method
     agreement need two measures or times, which these graphs of groups do not have, so they are not offered here. */
  const STYLES = [['solid', N_('Solid')], ['dashed', N_('Dashed')], ['dotted', N_('Dotted')]];
  function refRows(api) {
    const d = panelOf(api).d, R = d.refs || {}, p = panelOf(api), m = api.study.measures.find(x => x.id === p.measure), unit = m ? m.unit : '';
    const setR = (k, part) => setD(api, x => { x.refs = Object.assign({}, x.refs); x.refs[k] = Object.assign({}, x.refs[k], part); });
    const look = (k, r, label) => [
      C.row(api, label, C.seg(api, STYLES, r.style || (k === 'average' ? 'solid' : 'dashed'), v => setR(k, { style: v }))),
      C.row(api, N_('Colour, thickness'), [swatches(api, r.colour || '#000000', v => setR(k, { colour: v }), N_('Line colour')), C.num(api, r.width || 1, 'pt', { min: 0.25, max: 4, step: 0.25 }, v => setR(k, { width: v }), N_('Line thickness'))]),
    ];
    const tick = (k, words) => api.h('label', { class: 'ck' }, api.h('input', { type: 'checkbox', checked: R[k] && R[k].on === true ? true : null, onchange: e => setR(k, Object.assign({ on: e.target.checked }, k === 'average' ? null : k === 'value' ? { style: (R.value || {}).style || 'dashed', at: Number.isFinite((R.value || {}).at) ? R.value.at : autoMid(api) } : { style: (R.range || {}).style || 'dotted', from: Number.isFinite((R.range || {}).from) ? R.range.from : autoMid(api, 0.25), to: Number.isFinite((R.range || {}).to) ? R.range.to : autoMid(api, 0.75) })) }), tr(words));
    const out = [C.head(api, N_('Reference lines')), api.h('div', { class: 'r cks' }, tick('average', N_('Average line')), tick('value', N_('Line at a value I type')), tick('range', N_('Normal range lines')))];
    if (R.average && R.average.on) out.push(...look('average', R.average, N_('Average line')));
    if (R.value && R.value.on) out.push(C.row(api, N_('Line at'), [C.num(api, R.value.at, unit, { step: 'any' }, v => setR('value', { at: v }), N_('Line at')), C.text(api, R.value.label, v => setR('value', { label: v.slice(0, 40) || null }), N_('Line word'))]), ...look('value', R.value, N_('Value line')));
    if (R.range && R.range.on) out.push(C.row(api, N_('Normal range'), [C.num(api, R.range.from, unit, { step: 'any' }, v => setR('range', { from: v }), N_('Range from')), api.h('span', { class: 'u' }, tr('to')), C.num(api, R.range.to, unit, { step: 'any' }, v => setR('range', { to: v }), N_('Range to'))]), ...look('range', R.range, N_('Range lines')));
    return out;
  }
  /* Lines between points (still 08): pick two points on the graph, as many lines as wanted; each with its style,
     colour, thickness, an arrow end and a word. */
  function linkRows(api) {
    const d = panelOf(api).d, links = Array.isArray(d.links) ? d.links : [], on = api.ui.pick === 'link';
    const names = groupsOf(api).map(g => g.name);
    const said = key => { const [g, k] = key.split(':').map(Number); return tr('{group} point {n}', { group: names[g] || '', n: k + 1 }); };
    const cur = Math.min(Number.isInteger(api.ui.link) ? api.ui.link : links.length - 1, links.length - 1), L = links[cur] || {};
    const setL = (i, part) => setD(api, x => { x.links = (x.links || []).slice(); if (part === null) x.links.splice(i, 1); else x.links[i] = Object.assign({}, x.links[i], part); if (!x.links.length) delete x.links; });
    const out = [C.head(api, N_('Lines between points')),
      api.h('div', { class: 'r lnpick' }, api.h('button', { type: 'button', class: 'pk' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: () => { api.ui.pick = on ? null : 'link'; api.ui.linkA = null; api.render(); } }, tr(N_('Pick points on the graph'))))];
    if (links.length) out.push(api.h('div', { class: 'lnlist' }, links.map((x, i) => api.h('div', { class: 'ln' + (i === cur ? ' on' : '') },
      api.h('button', { type: 'button', class: 'lnname', onclick: () => { api.ui.link = i; api.render(); } }, tr('Line {n}: {a} to {b}', { n: i + 1, a: said(x.a), b: said(x.b) })),
      api.h('button', { type: 'button', class: 'x', 'aria-label': tr('Delete line {n}', { n: i + 1 }), onclick: () => { api.ui.link = null; setL(i, null); } }, '\u00d7')))));
    if (links.length) out.push(
      C.row(api, N_('Style'), C.seg(api, STYLES, L.style || 'solid', v => setL(cur, { style: v }))),
      C.row(api, N_('Colour'), [swatches(api, L.colour || '#000000', v => setL(cur, { colour: v }), N_('Line colour')), C.num(api, L.width || 1, 'pt', { min: 0.25, max: 4, step: 0.25 }, v => setL(cur, { width: v }), N_('Line thickness'))]),
      C.row(api, N_('Arrow'), C.seg(api, [['none', N_('None')], ['end', N_('One end')], ['both', N_('Both')]], L.arrow === 'both' ? 'both' : L.arrow === true || L.arrow === 'end' ? 'end' : 'none', v => setL(cur, { arrow: v === 'none' ? false : v }))),
      C.row(api, N_('Label'), C.text(api, L.label, v => setL(cur, { label: v.slice(0, 40) || null }), N_('Line word'))));
    if (on) out.push(api.h('div', { class: 'prompt', role: 'status' }, tr(api.ui.linkA ? 'Pick the second point for line {n}' : 'Pick the first point for line {n}', { n: links.length + 1 })));
    return out;
  }
  /* a round value part way up the axis drawn now, for a new line to start at */
  const autoMid = (api, f = 0.5) => { const r = api.last(), it = r && r.ok ? r.items[Math.min(api.ui.panel || 0, r.items.length - 1)] : null, a = it && it.axisNow; if (!a) return 0; const v = a.from + (a.to - a.from) * f; return Number((Math.round(v / a.step) * a.step).toPrecision(12)); };
  /* Label a point (still 04): pick it on the graph, then type; an empty box takes the label away. */
  const labelRow = api => {
    const on = api.ui.pick === 'label', i = Math.min(api.ui.panel || 0, api.fig().panels.length - 1), pt = api.ui.point && api.ui.point.panel === i ? api.ui.point.key : null;
    const labels = panelOf(api).d.labels || {};
    const box = C.text(api, pt ? labels[pt] : '', v => setD(api, x => { x.labels = Object.assign({}, x.labels); if (v) x.labels[pt] = v.slice(0, 60); else delete x.labels[pt]; if (!Object.keys(x.labels).length) delete x.labels; }), N_('Label'));
    if (!pt) box.setAttribute('disabled', '');
    return C.row(api, N_('Label a point'), [api.h('button', { type: 'button', class: 'pk' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', 'aria-label': tr('Label a point'), onclick: () => { api.ui.pick = on ? null : 'label'; api.render(); } }, tr(N_('Pick on the graph'))), box]);
  };
  NS.pickOther = (api, hit) => {
    if (api.ui.pick === 'link') {
      const i = Math.min(api.ui.panel || 0, api.fig().panels.length - 1);
      if (!api.ui.linkA || api.ui.linkA.panel !== i) { api.ui.linkA = { panel: i, key: hit.key }; api.render(); return; }
      if (api.ui.linkA.key === hit.key) return;
      const a = api.ui.linkA.key; api.ui.linkA = null; api.ui.pick = null;
      api.ui.link = null;
      setD(api, x => { x.links = (x.links || []).concat({ a, b: hit.key, style: 'solid' }); });
      return;
    }
    if (api.ui.pick === 'label') { api.ui.point = { panel: hit.item, key: hit.key }; api.ui.pick = null; api.render(); const b = document.querySelector('.tfp .form input[aria-label="' + tr('Label') + '"]'); if (b) b.focus(); } };
  NS.pick = (api, hit) => {
    const field = api.ui.pick;
    if (field === 'hidden' || field === 'ring') return setD(api, x => {
      x.marks = Object.assign({}, x.marks); x.marks.points = Object.assign({}, x.marks.points);
      const o = Object.assign({}, x.marks.points[hit.key]);
      if (o[field] === true) delete o[field]; else o[field] = true;
      if (Object.keys(o).length) x.marks.points[hit.key] = o; else delete x.marks.points[hit.key];
    });
    NS.pickOther(api, hit);
  };
  /* The graph picker (spec TF-G-1 to TF-G-5; Daniel, 4 Dec 2026): "Best for these data" open, each graph a small
     drawing of the person's own data; "Other graphs" behind one button, holding "Works, but shows less" and, closed
     again, "Does not fit", each with its one reason (graph-table.js). Hovering or focusing a graph shows it on the
     figure (api.preview); a click chooses it; one that does not fit asks first (NS.unfitAsk). Switching keeps every
     other setting of the panel (graphTable.apply). */
  const THUMB_KEEP = ['graph', 'unitLines', 'average', 'points', 'marks', 'interval', 'intervals', 'box'];
  function cropTo(r) {
    const it = (r.items || []).find(x => x && x.ok), m = /viewBox="([\d.\s-]+)"/.exec(r.svg);
    if (!it || !m || !(r.w > 0)) return r.svg;
    const vb = m[1].trim().split(/\s+/).map(Number), k = vb[2] / r.w, pad = 1;
    const box = [it.x - pad, it.y - pad, it.w + 2 * pad, it.h + 2 * pad].map(v => Math.round(v * k * 100) / 100);
    return r.svg.replace(m[0], 'viewBox="' + box.join(' ') + '"').replace(/^<svg([^>]*?) width="[^"]*"/, '<svg$1').replace(/^<svg([^>]*?) height="[^"]*"/, '<svg$1');
  }
  function thumbOf(api, id) {
    const p = panelOf(api), G = NS.graphTable, d0 = G.apply(p.d, id), d = {};
    for (const k of THUMB_KEEP) if (d0[k] !== undefined) d[k] = d0[k];
    Object.assign(d, { comparisons: 'none', size: { h: 40 }, titles: { y: '', x: '' } });
    const key = JSON.stringify([id, p.measure, d, api.fig().style || null]), cache = api.ui.thumbs = api.ui.thumbs || new Map();
    if (cache.has(key)) return cache.get(key);
    const f = { name: '', panels: [{ measure: p.measure, d }], layout: { rows: 1, cols: 1, gap: 0, width: 89, origin: 'free', empty: 'leave' }, letters: { on: false, size: 12 }, key: { show: false }, caption: { show: false }, style: api.fig().style };
    let r; try { r = api.M().draw(f, api.study, api.F()); } catch { r = { ok: false, reason: 'cannot-draw' }; }
    /* the tile shows the graph, not the 89 mm page it sits on (Daniel, 5 Dec 2026: "The figures are tiny ... crunched up into the corners"): the
       picture is cut to the panel's own box */
    const out = r.ok ? { ok: true, svg: cropTo(r) } : { ok: false, reason: r.reason };
    if (cache.size > 200) cache.clear();
    cache.set(key, out);
    return out;
  }
  /* a graph that fits: the panel's own note from an earlier "Use it anyway" goes, since it names a graph no longer drawn */
  function choose(api, id) {
    api.ui.previewing = null;
    api.change(() => { const f = api.fig(), i = Math.min(api.ui.panel || 0, f.panels.length - 1); f.panels[i].d = NS.graphTable.apply(f.panels[i].d, id); dropNote(f, i); });
  }
  const dropNote = (f, i) => { if (Array.isArray(f.notes)) { f.notes = f.notes.filter(n => n.panel !== i); if (!f.notes.length) delete f.notes; } };
  /* TF-G-4: a graph that does not fit asks once; "Use it anyway" draws it and adds a note naming the problem */
  NS.unfitAsk = (api, id, why) => { api.ui.ask = { id, why: why || '' }; api.render(); };
  NS.unfitAnswer = (api, yes) => {
    const a = api.ui.ask; api.ui.ask = null;
    if (!a || !yes) { api.render(); return; }
    const f0 = api.fig(), i = Math.min(api.ui.panel || 0, f0.panels.length - 1), name = tr(NS.graphTable.CHOICES[a.id].name);
    const text = (f0.panels.length > 1 ? String.fromCharCode(65 + i) + ': ' : '') + tr('{graph}: this graph does not fit these data. {reason}', { graph: name, reason: tr(a.why) });
    api.ui.previewing = null;
    api.change(() => { const f = api.fig(); f.panels[i].d = NS.graphTable.apply(f.panels[i].d, a.id); dropNote(f, i); f.notes = (f.notes || []).concat({ panel: i, graph: a.id, text }); });
  };
  NS.deleteNote = (api, k) => { api.ui.noteSel = null; api.change(() => { const f = api.fig(); if (Array.isArray(f.notes)) { f.notes.splice(k, 1); if (!f.notes.length) delete f.notes; } }); };
  function noteRows(api) {
    const f = api.fig(), i = Math.min(api.ui.panel || 0, f.panels.length - 1), notes = Array.isArray(f.notes) ? f.notes : [];
    const k = notes.findIndex(n => n.panel === i);
    if (k < 0) return [];
    return [C.row(api, N_('Note on the figure'), api.h('button', { type: 'button', class: 'pk', 'aria-label': tr('Delete the note'), onclick: () => NS.deleteNote(api, k) }, tr('Delete')))];
  }
  /* Daniel, 4 Dec 2026 (Part A): one ranked grid, best first, the poorest last; only the short title under each tile; the
     plain reason shows on hover or focus and, otherwise, for the graph chosen; a graph that does not fit still asks once. */
  function tile(api, id, tier, why, now, say) {
    const G = NS.graphTable, t = thumbOf(api, id), on = id === now, can = t.ok;
    const candidate = G.apply(panelOf(api).d, id);
    let spoken = G.CHOICES[id].name;
    if (candidate.graph === 'dots') {
      const mode = NS.model.errorBarOf(candidate);
      if (mode === 'sd') spoken = candidate.unitLines
        ? N_('Joined dots with mean and standard deviation')
        : N_('Dots with mean and standard deviation');
      if (mode === 'none') spoken = candidate.unitLines
        ? N_('Joined dots without intervals') : N_('Dots without intervals');
    }
    const pic = api.h('span', { class: 'gpic', 'aria-hidden': 'true' });
    if (can) { pic.innerHTML = t.svg; const s = pic.firstElementChild; if (s) s.setAttribute('class', 'g'); }   // made by the figures module, which escapes every text (as figure-page.js); class g: the page's icon style stays off it
    const reason = why ? tr(why) : !can ? tr('These data cannot be drawn this way.') : tier === 'best' ? tr('Best for these data.') : null;
    const pv = v => { if (typeof api.preview === 'function') api.preview(v); }, show = () => { say(reason); if (can && !on) pv(id); }, hide = () => { say(null); pv(null); };
    return api.h('button', { type: 'button', class: 'gt ' + tier + (on ? ' on' : ''), 'data-graph': id, 'aria-pressed': on ? 'true' : 'false', disabled: can ? null : true, 'data-why': reason || null,
      'aria-label': tr(spoken) + (on ? ', ' + tr('Chosen') : '') + (reason ? '. ' + reason : ''),
      onmouseenter: show, onfocus: show, onmouseleave: hide, onblur: hide,
      onclick: () => { if (!can || on) return; if (tier === 'unfit' && NS.unfitAsk) { pv(null); NS.unfitAsk(api, id, why); } else choose(api, id); } },
      pic, api.h('span', { class: 'gtn' }, tr(G.SHORT[id] || G.CHOICES[id].name)));
  }
  function graphPicker(api) {
    const G = NS.graphTable, p = panelOf(api), m = api.study.measures.find(x => x.id === p.measure);
    const T = G.tiers(api.study, m), now0 = G.choiceOf(p.d, T.row);
    /* dots with a median error bar (a figure-only plot's first look) light the dots tile when these data offer no median tile of their own (route sweep, 16 Dec 2026) */
    const ids = [...T.best, ...T.less.map(x => x.id), ...T.unfit.map(x => x.id)], alt = { median: 'dots', linesMedian: 'lines' }[now0];
    const now = !ids.includes(now0) && alt && ids.includes(alt) ? alt : now0;
    const ranked = [...T.best.map(id => ({ id, tier: 'best', why: null })), ...T.less.map(x => ({ id: x.id, tier: 'less', why: x.why })), ...T.unfit.map(x => ({ id: x.id, tier: 'unfit', why: x.why }))].filter(x => x.id === now || thumbOf(api, x.id).ok);   // a graph these data cannot be drawn as is left out: an empty tile cannot be chosen
    const cur = ranked.find(x => x.id === now), own = cur ? (cur.why ? tr(cur.why) : cur.tier === 'best' ? tr('Best for these data.') : '') : '';
    const line = api.h('div', { class: 'r why gwhy', role: 'status' }); line.textContent = own;
    const say = words => { line.textContent = words || own; };
    return [C.head(api, N_('Graph, best first')), api.h('div', { class: 'gts', role: 'group', 'aria-label': tr('Graph') }, ranked.map(x => tile(api, x.id, x.tier, x.why, now, say))), line];
  }
  const icon = (api, open) => (api.icon ? api.icon(open ? 'chevron-up' : 'chevron-down', 'i') : null);
  /* the graphs that can be drawn side-on: groups of values, not joined, not a broken axis (figures/horizontal.js) */
  NS.orientationAllowed = d => { const F = root.TallyFigures; return !!(F && F.horizontal && F.horizontal.allowed(d)); };
  /* Group order: each group with up and down buttons; the order is d.groupOrder (page-model.js); the first is nearest the axis start */
  function orderRows(api) {
    const p = panelOf(api), m = api.study.measures.find(x => x.id === p.measure), n = m ? m.groups.length : 0;
    if (n < 2 || !['dots', 'box', 'violin', 'bardots', 'bar', 'diff', undefined].includes(p.d.graph)) return [];
    const o = NS.model.orderOf(p.d, n) || Array.from({ length: n }, (x, i) => i);
    const move = (k, by) => k + by >= 0 && k + by < n && setD(api, x => { const q = (NS.model.orderOf(x, n) || o).slice(), t = q[k]; q[k] = q[k + by]; q[k + by] = t; if (q.every((v, i) => v === i)) delete x.groupOrder; else x.groupOrder = q; });
    return [C.head(api, N_('Group order')), ...o.map((gi, k) => C.row(api, m.groups[gi].name, [
      api.h('button', { type: 'button', class: 'mv', disabled: k === 0 ? true : null, 'aria-label': tr('Move {name} up', { name: m.groups[gi].name }), onclick: () => move(k, -1) }, '\u2191'),
      api.h('button', { type: 'button', class: 'mv', disabled: k === n - 1 ? true : null, 'aria-label': tr('Move {name} down', { name: m.groups[gi].name }), onclick: () => move(k, 1) }, '\u2193')], 'ordr'))];
  }
  /* Error bars: hover-explained choices with "recommended" in grey italics when Tally is sure (no ugly (i) circles; Daniel, 13 Dec 2026) */
  const EB_WORDS = { ci95: N_('Mean and 95% CI'), sd: N_('Mean and SD'), iqr: N_('Median + IQR'), none: N_('None') };
  const EB_TIPS = {
    ci95: N_('Shows how precisely each group mean is estimated. Best when comparing group averages.'),
    sd: N_('Shows the spread of individual readings around the mean. Best for describing natural variation.'),
    iqr: N_('Shows the middle 50% of values around the median. Best for skewed data, rank tests, or outliers.'),
    none: N_('Shows only the individual points or group means with no error bars.'),
  };
  function ebChooser(api, ranked, current, onPick, recKey) {
    return api.h('div', { class: 'eb-list', role: 'radiogroup', 'aria-label': tr('Error bars') },
      ranked.map(k => api.h('button', {
        type: 'button',
        class: 'eb-opt' + (k === current ? ' on' : ''),
        role: 'radio',
        'aria-checked': k === current ? 'true' : 'false',
        'aria-label': tr(EB_WORDS[k]),
        'aria-description': (recKey === k ? tr('recommended') + '. ' : '') + tr(EB_TIPS[k] || ''),
        title: tr(EB_TIPS[k] || ''),
        onclick: () => onPick(k),
      },
      api.h('span', { class: 'eb-lbl' }, tr(EB_WORDS[k])),
      recKey && k === recKey ? api.h('em', { class: 'eb-rec' }, tr('recommended')) : null)));
  }
  function errorBarRows(api) {
    const p = panelOf(api), d = p.d, m = api.study.measures.find(x => x.id === p.measure);
    if (!m || (d.graph || 'dots') !== 'dots') return [];
    const M = NS.model, eb = M.errorBars(api.study, m);
    const cur = M.errorBarOf(d);
    const recKey = eb.ranked && eb.ranked[0] !== 'none' ? eb.ranked[0] : null;
    return [C.row(api, N_('Show'), ebChooser(api, eb.ranked, cur, k => setD(api, x => { const n = M.withErrorBar(x, k); for (const key of ['average', 'intervals']) { if (key in n) x[key] = n[key]; else delete x[key]; } }), recKey), 'eb wrap'),
      C.why(api, eb.why)];
  }
  const letterOf = api => String.fromCharCode(65 + Math.min(api.ui.panel || 0, api.fig().panels.length - 1));

  /* a long journal name shown by its first part, so it never runs under the chevron ("Springer (Springer Nature journals outside ...)" -> "Springer"); the full name is the tooltip */
  const shortName = n => {
    const t = String(n), m = / \(([^)]*)\)$/.exec(t);
    if (t.length <= 30 || !m) return t;
    const before = t.slice(0, m.index);
    return before.length <= 28 || m[1].length >= before.length ? before : m[1];   /* "Association for Psychological Science (Psychological Science)" -> "Psychological Science" */
  };
  /* ---- Exploratory test suggestions for descriptive / figure-only plots (Daniel, 13 Dec 2026) ---- */
  function isSkewedMeasure(m) {
    return !!((m && m.groups) || []).some(g => {
      const v = (g.values || []).filter(x => typeof x === 'number' && Number.isFinite(x)), n = v.length;
      if (n < 8) return false;
      const mu = v.reduce((a, b) => a + b, 0) / n;
      const m2 = v.reduce((a, b) => a + (b - mu) ** 2, 0) / n;
      const m3 = v.reduce((a, b) => a + (b - mu) ** 3, 0) / n;
      return m2 > 0 && Math.abs(m3 / Math.pow(m2, 1.5)) > 1;
    });
  }
  function allPositiveMeasure(m) {
    const gs = (m && m.groups) || [];
    return gs.length > 0 && gs.every(g => (g.values || []).length > 0 && g.values.every(v => typeof v === 'number' && Number.isFinite(v) && v > 0));
  }
  function suggestTests(study, panel) {
    if (!study) return { kind: 'none', summary: '', tests: [] };
    const pm = study.plotMeta || {};
    const d = (panel && panel.d) || {};
    const m = panel && Array.isArray(study.measures) ? (study.measures.find(x => x.id === panel.measure) || study.measures[0]) : (study.measures && study.measures[0]);
    const tests = [];

    /* 1. Multi-timepoint / growth curve */
    if (study.timeCourse) {
      const tc = study.timeCourse;
      const gCol = d.splitGroup !== undefined ? d.splitGroup : tc.groupCol;
      const gChoice = (tc.groupChoices || []).find(c => c.col === gCol);
      const gName = gCol >= 0 ? (gChoice ? gChoice.name : tc.groupName) : '';
      const k = tc.cols.length;
      const allPos = tc.rows.every(r => r.vals.every(v => v === null || v > 0));
      const baseCfg = { layout: 'wide', cols: tc.cols.slice(), paired: true, splitGroup: gCol, timeCourse: true };
      const byG = gName ? tr(' and compare {g} curves', { g: gName }) : '';
      tests.push({
        id: 'rmanova', name: tr('Repeated-measures ANOVA'), tag: tr('Suggested'),
        why: tr('Tests change across all {k} timepoints{byG}, with Holm-adjusted per-timepoint comparisons.', { k, byG }),
        cfg: baseCfg,
      });
      tests.push({
        id: 'friedman', name: tr('Friedman test (ranked)'),
        why: tr('Non-parametric test across repeated timepoints when values are skewed or contain outliers.'),
        cfg: baseCfg,
      });
      if (allPos) {
        tests.push({
          id: 'logrmanova', name: tr('Log repeated-measures ANOVA'),
          why: tr('Compares percentage or fold changes over time when spread grows with the mean.'),
          cfg: baseCfg,
        });
      }
      const span = k >= 2 ? `${tc.categories[0]} to ${tc.categories[k - 1]}` : (tc.categories[0] || '');
      return { kind: 'timecourse', summary: gName ? tr('{span} by {g}', { span, g: gName }) : span, tests };
    }

    /* 2. XY scatter / relationship (two continuous variables, optionally split by group) */
    if (study.relate) {
      const rel = study.relate;
      const rr = NS.xy && NS.xy.resolveRelate ? NS.xy.resolveRelate(d, rel) : null;
      const swap = d.swapXY === true;
      const xCol = rr ? rr.xCol : (swap ? rel.yCol : rel.xCol), yCol = rr ? rr.yCol : (swap ? rel.xCol : rel.yCol);
      const xName = rr ? rr.xName : (swap ? rel.yName : rel.xName), yName = rr ? rr.yName : (swap ? rel.xName : rel.yName);
      const gCol = d.splitGroup !== undefined ? d.splitGroup : rel.groupCol;
      const gChoice = (rel.groupChoices || []).find(c => c.col === gCol);
      const gName = gCol >= 0 ? (gChoice ? gChoice.name : rel.groupName) : '';
      const baseCfg = { layout: 'wide', cols: [xCol, yCol], paired: true, splitGroup: gCol, showLine: true, showBand: true };
      tests.push({
        id: 'regression',
        name: gName ? tr('Linear regression by {g}', { g: gName }) : tr('Linear regression'),
        tag: tr('Suggested'),
        why: gName
          ? tr('Fits trend lines for each {g} group and compares slopes and elevations (ANCOVA).', { g: gName })
          : tr('Fits a straight line predicting {y} from {x}, with slope, R\u00b2, and 95% CI.', { y: yName, x: xName }),
        cfg: baseCfg,
      });
      tests.push({
        id: 'pearson', name: tr('Pearson correlation'),
        why: tr('Measures how tightly {x} and {y} follow a straight-line relationship (r and 95% CI).', { x: xName, y: yName }),
        cfg: baseCfg,
      });
      tests.push({
        id: 'spearman', name: tr('Spearman rank correlation'),
        why: tr('Tests a steady upward or downward trend without assuming a straight line or normal spread.'),
        cfg: Object.assign({}, baseCfg, { showLine: false, showBand: false }),
      });
      return { kind: 'scatter', summary: gName ? tr('{y} vs {x} by {g}', { y: yName, x: xName, g: gName }) : tr('{y} vs {x}', { y: yName, x: xName }), tests };
    }

    /* 3. Grouped long layout (2 groups or 3+ groups) */
    if (pm.mode === 'groups' && m && Array.isArray(m.groups) && m.groups.length >= 2) {
      const k = m.groups.length;
      const isSkew = isSkewedMeasure(m);
      const allPos = allPositiveMeasure(m);
      const mCol = Number.isInteger(m.col) ? m.col : (pm.cols && pm.cols[0]);
      const cfg = { layout: 'long', group: pm.groupCol, measure: mCol, paired: false };
      if (k === 2) {
        tests.push({
          id: 'welch', name: tr("Welch's t-test"), tag: !isSkew ? tr('Suggested') : null,
          why: tr('Default comparison of two group means (handles unequal spread between groups).'),
          cfg,
        });
        tests.push({
          id: 'mannwhitney', name: tr('Mann-Whitney test'), tag: isSkew ? tr('Matches skewed data') : null,
          why: tr('Compares two groups by rank when values are lopsided or have outliers.'),
          cfg,
        });
        if (allPos) {
          tests.push({
            id: 'logwelch', name: tr("Welch's t-test on log values"),
            why: tr('Compares the ratio (fold difference) between the two groups.'),
            cfg,
          });
        }
      } else {
        tests.push({
          id: 'welchanova', name: tr("Welch's ANOVA"), tag: !isSkew ? tr('Suggested') : null,
          why: tr('Default comparison of means across all {k} groups (handles unequal spread).', { k }),
          cfg,
        });
        tests.push({
          id: 'kruskal', name: tr('Kruskal-Wallis test'), tag: isSkew ? tr('Matches skewed data') : null,
          why: tr('Compares all {k} groups by rank when values are lopsided or have outliers.', { k }),
          cfg,
        });
        if (allPos) {
          tests.push({
            id: 'logwelchanova', name: tr("Log Welch's ANOVA"),
            why: tr('Compares fold differences across all {k} groups on a multiplicative scale.', { k }),
            cfg,
          });
        }
      }
      const mLabel = m.unit ? `${m.name} (${m.unit})` : m.name;
      return { kind: k === 2 ? 'two_groups' : 'multi_groups', summary: pm.groupName ? tr('{m} by {g}', { m: mLabel, g: pm.groupName }) : mLabel, tests };
    }

    /* 4. Wide columns side by side (paired or independent columns) */
    if ((pm.mode === 'wideGroups' || pm.mode === 'paired') && Array.isArray(pm.cols) && pm.cols.length >= 2) {
      const k = pm.cols.length;
      const isSkew = isSkewedMeasure(m);
      const allPos = allPositiveMeasure(m);
      if (k === 2) {
        if (pm.mode === 'paired') {
          tests.push({ id: 'pairedt', name: tr('Paired t-test'), tag: !isSkew ? tr('Suggested') : null, why: tr('Tests the average within-individual change between the two columns.'), cfg: { layout: 'wide', cols: pm.cols.slice(), paired: true } });
          tests.push({ id: 'wilcoxon', name: tr('Wilcoxon signed-rank test'), tag: isSkew ? tr('Matches skewed data') : null, why: tr('Non-parametric test of paired differences when changes are skewed.'), cfg: { layout: 'wide', cols: pm.cols.slice(), paired: true } });
          if (allPos) tests.push({ id: 'logpairedt', name: tr('Log paired t-test'), why: tr('Tests the average fold change between paired readings.'), cfg: { layout: 'wide', cols: pm.cols.slice(), paired: true } });
        } else {
          tests.push({ id: 'welch', name: tr("Welch's t-test"), tag: !isSkew ? tr('Suggested') : null, why: tr('Compares the two columns as independent groups.'), cfg: { layout: 'wide', cols: pm.cols.slice(), paired: false } });
          tests.push({ id: 'pairedt', name: tr('Paired t-test'), why: tr('Use this instead if each row is the same individual measured twice.'), cfg: { layout: 'wide', cols: pm.cols.slice(), paired: true } });
          tests.push({ id: 'mannwhitney', name: tr('Mann-Whitney test'), tag: isSkew ? tr('Matches skewed data') : null, why: tr('Compares two independent columns by rank when values are skewed.'), cfg: { layout: 'wide', cols: pm.cols.slice(), paired: false } });
        }
      } else {
        tests.push({ id: 'welchanova', name: tr("Welch's ANOVA"), tag: !isSkew ? tr('Suggested') : null, why: tr('Compares all {k} columns as independent groups.', { k }), cfg: { layout: 'wide', cols: pm.cols.slice(), paired: false } });
        tests.push({ id: 'rmanova', name: tr('Repeated-measures ANOVA'), why: tr('Use this if each row is the same individual measured across all {k} columns.', { k }), cfg: { layout: 'wide', cols: pm.cols.slice(), paired: true, timeCourse: true } });
        tests.push({ id: 'kruskal', name: tr('Kruskal-Wallis test'), tag: isSkew ? tr('Matches skewed data') : null, why: tr('Compares all {k} independent columns by rank.', { k }), cfg: { layout: 'wide', cols: pm.cols.slice(), paired: false } });
      }
      return { kind: pm.mode, summary: tr('{k} columns', { k }), tests };
    }

    /* 5. Single numeric column (no group split) */
    if (m) {
      const mCol = Number.isInteger(m.col) ? m.col : (pm.cols && pm.cols[0]);
      const isSkew = isSkewedMeasure(m);
      tests.push({
        id: 'desc:summary', name: tr('Summary table & normality'), tag: tr('Suggested'),
        why: tr('Mean, SD, median, IQR, range, and distribution shape checks (no hypothesis test).'),
        cfg: { layout: 'wide', cols: Number.isInteger(mCol) ? [mCol] : [] },
        noGuard: true,
      });
      tests.push({
        id: 'onesample', name: tr('One-sample t-test'),
        why: tr('Compares the sample mean against a fixed target or reference value.'),
        cfg: { layout: 'wide', cols: Number.isInteger(mCol) ? [mCol] : [], paired: false },
      });
      tests.push({
        id: 'wilcoxon1', name: tr('One-sample Wilcoxon test'), tag: isSkew ? tr('Matches skewed data') : null,
        why: tr('Compares the sample median against a reference value when values are skewed.'),
        cfg: { layout: 'wide', cols: Number.isInteger(mCol) ? [mCol] : [], paired: false },
      });
      const mLabel = m.unit ? `${m.name} (${m.unit})` : m.name;
      return { kind: 'single', summary: mLabel, tests };
    }
    return { kind: 'none', summary: '', tests: [] };
  }

  function exploreTestsSection(api) {
    const study = api.study;
    if (!study || study.figureOnly !== true) return [];
    const p = panelOf(api);
    const pm = study.plotMeta || {};
    const info = suggestTests(study, p);
    if (!info.tests.length) return [];
    const ex = api.explore || null;
    const annotated = !!(pm.hasTitles && (pm.hasUnits || pm.hasSubject));
    const annText = annotated
      ? tr('Annotated: {s}', { s: info.summary || tr('ready to explore') })
      : tr('Add column units or subject name in Label headers for richer captions and methods.');
    return [
      api.h('details', { class: 'exp-box', id: 'tfp-explore-box' },
        api.h('summary', { class: 'exp-hd' },
          api.h('span', { class: 'exp-pill' }, tr('Data exploration')),
          api.h('b', null, tr('Tests you could use ({n})', { n: info.tests.length })),
          api.h('span', { class: 'exp-chev', 'aria-hidden': 'true' }, '\u25be')),
        api.h('div', { class: 'exp-body' },
          api.h('p', { class: 'exp-note' }, tr('No test has been run yet. Choosing a test after viewing your figure is exploratory, not pre-planned.')),
          api.h('div', { class: 'exp-ann' + (annotated ? ' ok' : '') },
            api.h('span', null, annText),
            !annotated && ex && ex.openLabels ? api.h('button', { type: 'button', class: 'exp-lnk', onclick: () => ex.openLabels(pm.cols && pm.cols[0]) }, tr('Label headers')) : null),
          api.h('div', { class: 'exp-list' }, info.tests.map(item =>
            api.h('div', { class: 'exp-item', 'data-test': item.id },
              api.h('div', { class: 'exp-top' },
                api.h('span', { class: 'exp-name' }, item.name),
                item.tag ? api.h('span', { class: 'exp-tag' }, item.tag) : null),
              api.h('p', { class: 'exp-why' }, item.why),
              api.h('div', { class: 'exp-acts' },
                !item.noGuard && root.TallyOnePager && root.TallyOnePager.open
                  ? api.h('button', { type: 'button', class: 'exp-btn', onclick: () => root.TallyOnePager.open(item.id) }, tr('Plain guide'))
                  : null,
                ex && ex.runTest
                  ? api.h('button', { type: 'button', class: 'exp-btn pri', onclick: () => ex.runTest(item, study) }, item.noGuard ? tr('Open summary') : tr('Run exploratory\u2026'))
                  : null)))),
          ex && ex.openGuide
            ? api.h('div', { class: 'exp-foot' },
                api.h('button', { type: 'button', class: 'pk', onclick: () => ex.openGuide() }, tr('Help choose statistics (full walkthrough)')))
            : null)),
    ];
  }

  const parts = {
    /* Graph & Stats: which panel, what it measures, the graph, and what the marks over the points say */
    graph(api) {
      const p = panelOf(api), d = p.d, f = api.fig(), iv = d.interval || {};
      const rel = api.study && api.study.relate;
      const tc = api.study && api.study.timeCourse;
      const pm = api.study && api.study.figureOnly === true ? api.study.plotMeta : null;
      const isXy = ['scatter', 'fit', 'curve', 'timecourse'].includes(d.graph);
      const figGroupSplit = pm && !rel && !tc && (pm.mode === 'groups' || pm.mode === 'single') && Array.isArray(pm.groupChoices) && pm.groupChoices.length && api.explore && api.explore.changeSplit
        ? [C.row(api, N_('Split by group'), C.select(api, [['-1', N_('All together (no split)')], ...pm.groupChoices.map(c => [String(c.col), c.name])], String(pm.groupCol >= 0 ? pm.groupCol : -1), v => api.explore.changeSplit(pm, Number(v)), N_('Split by group')))]
        : [];
      const tcRec = api.study && api.study.figureOnly ? 'sd' : 'ci95';
      const tcControls = tc ? [
        C.head(api, N_('Growth / time-course')),
        tc.groupChoices && tc.groupChoices.length
          ? C.row(api, N_('Split by group'), C.select(api, [['-1', N_('All together (no split)')], ...tc.groupChoices.map(c => [String(c.col), c.name])], String(d.splitGroup !== undefined ? d.splitGroup : tc.groupCol), v => setD(api, x => { x.splitGroup = Number(v); }), N_('Split by group')))
          : null,
        !(api.study && api.study.figureOnly) && (d.splitGroup !== undefined ? d.splitGroup >= 0 : tc.groupCol >= 0)
          ? C.row(api, N_('P value marks'), C.seg(api, [['stars', N_('Stars')], ['exact', N_('Exact P')], ['off', N_('Off')]], d.pMarks || 'stars', v => setD(api, x => { x.pMarks = v; })))
          : null,
        C.row(api, N_('Error bars'), ebChooser(api, [tcRec, ...['ci95', 'sd', 'iqr', 'none'].filter(k => k !== tcRec)], d.errorBar || tc.errorBar || tcRec, v => setD(api, x => { x.errorBar = v; }), tcRec), 'eb wrap'),
        C.row(api, N_('Individual lines'), C.toggle(api, d.showIndiv !== undefined ? d.showIndiv === true : tc.showIndiv === true, v => setD(api, x => { x.showIndiv = v; }), N_('Individual lines'))),
      ].filter(Boolean) : [];
      const relRes = rel && NS.xy && NS.xy.resolveRelate ? NS.xy.resolveRelate(d, rel) : null;
      const relXCol = relRes ? relRes.xCol : (rel ? (d.swapXY === true ? rel.yCol : rel.xCol) : -1);
      const relYCol = relRes ? relRes.yCol : (rel ? (d.swapXY === true ? rel.xCol : rel.yCol) : -1);
      const relateControls = rel ? [
        C.head(api, N_('Scatter & trend lines')),
        Array.isArray(rel.numChoices) && rel.numChoices.length >= 2
          ? C.row(api, N_('X axis'), C.select(api, rel.numChoices.map(c => [String(c.col), c.name]), String(relXCol), v => setD(api, x => {
              const nextX = Number(v);
              x.xCol = nextX;
              x.yCol = nextX === relYCol ? relXCol : relYCol;
              x.swapXY = false;
            }), N_('X axis column')))
          : null,
        Array.isArray(rel.numChoices) && rel.numChoices.length >= 2
          ? C.row(api, N_('Y axis'), C.select(api, rel.numChoices.map(c => [String(c.col), c.name]), String(relYCol), v => setD(api, x => {
              const nextY = Number(v);
              x.yCol = nextY;
              x.xCol = nextY === relXCol ? relYCol : relXCol;
              x.swapXY = false;
            }), N_('Y axis column')))
          : null,
        C.row(api, N_('Axes'), api.h('button', { type: 'button', class: 'pk', onclick: () => setD(api, x => {
          if (Array.isArray(rel.numChoices) && rel.numChoices.length >= 2) {
            x.xCol = relYCol; x.yCol = relXCol; x.swapXY = false;
          } else { x.swapXY = !x.swapXY; }
        }) }, tr('Swap X and Y axes'))),
        rel.groupChoices && rel.groupChoices.length
          ? C.row(api, N_('Split by group'), C.select(api, [['-1', N_('All together (no split)')], ...rel.groupChoices.map(c => [String(c.col), c.name])], String(d.splitGroup !== undefined ? d.splitGroup : rel.groupCol), v => setD(api, x => { x.splitGroup = Number(v); }), N_('Split by group')))
          : null,
        (() => {
          if (d.graph === 'curve') return null;
          const gColNow = d.splitGroup !== undefined ? d.splitGroup : rel.groupCol;
          const trendOn = d.graph === 'fit' && !(d.fit && d.fit.line === false);
          const lbl = Number.isInteger(gColNow) && gColNow >= 0 ? N_('Trend lines (per group)') : N_('Trend line');
          return C.row(api, lbl, C.toggle(api, trendOn, v => setD(api, x => {
            x.graph = v ? 'fit' : 'scatter';
            x.fit = Object.assign({}, x.fit, { line: v, band: v ? (x.fit && typeof x.fit.band === 'boolean' ? x.fit.band : true) : false });
          }), lbl));
        })(),
        d.graph === 'fit' && !(d.fit && d.fit.line === false)
          ? C.row(api, N_('95% CI band'), C.toggle(api, !(d.fit && d.fit.band === false), v => setD(api, x => { x.fit = Object.assign({}, x.fit, { band: v }); }), N_('95% CI band')))
          : null,
        d.graph === 'fit' && !(d.fit && d.fit.line === false)
          ? C.row(api, N_('Equation & R\u00b2'), C.toggle(api, !!(d.fit && d.fit.showEq === true), v => setD(api, x => { x.fit = Object.assign({}, x.fit, { showEq: v }); }), N_('Show equation and R squared')))
          : null,
      ].filter(Boolean) : [];
      return [
        f.panels.length > 1 ? C.row(api, N_('Panel'), C.seg(api, f.panels.map((x, i) => [String(i), String.fromCharCode(65 + i)]), String(Math.min(api.ui.panel || 0, f.panels.length - 1)), k => { api.ui.panel = +k; api.render(); })) : null,
        !rel && !tc ? C.row(api, N_('Measure'), C.select(api, api.study.measures.map(m => [m.id, m.name]), p.measure, v => api.change(() => { panelOf(api).measure = v; }), N_('Measure'))) : null,
        ...figGroupSplit,
        ...tcControls,
        ...relateControls,
        ...(!tc ? (NS.graphTable ? graphPicker(api) : [C.row(api, N_('Graph'), C.select(api, GRAPHS, d.graph || 'dots', v => setD(api, x => { x.graph = v; }), N_('Graph')))]) : []),
        ...noteRows(api),
        /* Exact P, Stars or Off (DECISIONS 5 Dec 2026: "P on figures: user picks Exact, Stars (* to ****) or Off"): one choice for the figure,
           set on every panel that can carry Welch brackets; Off is comparisons 'none'; an old file without pMarks shows Exact */
        canBracket(api.study, d) ? C.row(api, N_('P value brackets'), C.seg(api, [['exact', N_('Exact P')], ['stars', N_('Stars')], ['off', N_('Off')]], d.comparisons === 'none' ? 'off' : d.pMarks === 'stars' ? 'stars' : 'exact', v => api.change(() => {
          for (const q of api.fig().panels) if (canBracket(api.study, q.d)) { const x = q.d = Object.assign({}, q.d); x.comparisons = v === 'off' ? 'none' : 'pairs'; if (v === 'stars') x.pMarks = 'stars'; else if (v === 'exact') delete x.pMarks; }
        }))) : null,
        /* the bracket's ends beside the P choices (Daniel, 5 Dec 2026: "A straight line, more of an angle line like you have here, or a long line the whole way down") */
        canBracket(api.study, d) && d.comparisons !== 'none' ? C.row(api, N_('Bracket ends'), C.seg(api, [['flat', N_('Flat')], ['short', N_('Short')], ['long', N_('Long')]], (d.brackets && d.brackets.ends) || 'short', v => api.change(() => { for (const q of api.fig().panels) q.d = Object.assign({}, q.d, { brackets: Object.assign({}, q.d.brackets, { ends: v }) }); }))) : null,   /* every panel of the figure: one look for its brackets */
        !isXy && (d.graph || 'dots') === 'dots' ? C.head(api, N_('Error bars')) : null,
        ...(!isXy ? errorBarRows(api) : []),
        !isXy && (d.graph || 'dots') === 'dots' && d.intervals !== 'none' ? C.row(api, N_('Mark'), C.select(api, INTERVAL_SHAPES, iv.shape || 'bracket', v => setD(api, x => { x.interval = Object.assign({ place: 'beside' }, x.interval, { shape: v }); }), N_('Mark'))) : null,
        !isXy && (d.graph || 'dots') === 'dots' && d.intervals !== 'none' ? C.row(api, N_('Place'), C.select(api, PLACES, iv.place || 'beside', v => setD(api, x => { x.interval = Object.assign({ shape: 'bracket' }, x.interval, { place: v }); }), N_('Place'))) : null,
      ];
    },
    points(api) {
      const d = panelOf(api).d, st = styleOf(api), pts = d.points || {}, mk = markOf(api);
      const some = picked(api), names = groupsOf(api).map(g => g.name);
      const unpick = g => { api.ui.sel = Object.assign({}, api.ui.sel, { groups: some.filter(x => x !== g) }); api.render(); };
      const add = v => { if (v === '') return; const i = Math.min(api.ui.panel || 0, api.fig().panels.length - 1); api.ui.sel = { panel: i, groups: some.concat(+v) }; api.render(); };
      const i = Math.min(api.ui.panel || 0, api.fig().panels.length - 1);
      const selPt = api.ui.point && api.ui.point.panel === i ? api.ui.point : null;
      const shapeSection = (d.graph === 'violin' || d.graph === 'box') ? [
        C.head(api, d.graph === 'violin' ? N_('Violin outline') : N_('Box and whiskers')),
        C.row(api, N_('Outline colour'), swatches(api, (d.box && d.box.ink) || '#000000', v => setD(api, x => { x.box = Object.assign({}, x.box, { ink: v }); }), N_('Outline colour'), (f, col) => { const q = f.panels[Math.min(api.ui.panel || 0, f.panels.length - 1)]; q.d.box = Object.assign({}, q.d.box, { ink: col }); })),
      ] : [];
      const togglePt = (key, field) => setD(api, x => {
        x.marks = Object.assign({}, x.marks); x.marks.points = Object.assign({}, x.marks.points);
        const o = Object.assign({}, x.marks.points[key]);
        if (o[field] === true) delete o[field]; else o[field] = true;
        if (Object.keys(o).length) x.marks.points[key] = o; else delete x.marks.points[key];
      });
      const isXy = ['scatter', 'fit', 'curve', 'timecourse'].includes(d.graph);
      const fitStyleSection = (() => {
        if (d.graph !== 'fit' || (d.fit && d.fit.line === false)) return [];
        const fitObj = d.fit || {};
        const rLast = api.last && api.last();
        const itLast = rLast && rLast.ok && rLast.items ? rLast.items[Math.min(api.ui.panel || 0, rLast.items.length - 1)] : null;
        const ser = itLast && itLast.data && Array.isArray(itLast.data.series) && itLast.data.series.length > 1 ? itLast.data.series : null;
        const H = (api.F() && api.F().make && api.F().make.HUES) || ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9', '#f0e442', '#000000'];
        const fgIdx = ser && Number.isInteger(api.ui.fitGroup) && api.ui.fitGroup >= 0 && api.ui.fitGroup < ser.length ? api.ui.fitGroup : -1;
        const curSpec = fgIdx >= 0 ? ((fitObj.groups && fitObj.groups[fgIdx]) || {}) : fitObj;
        const defCol = fgIdx >= 0
          ? ((d.marks && d.marks.groups && d.marks.groups[fgIdx] && d.marks.groups[fgIdx].fill) || H[fgIdx % H.length])
          : (ser ? '' : '#000000');
        const curCol = curSpec.colour || (fgIdx < 0 && !ser ? (fitObj.colour || defCol) : defCol);
        const curStyle = curSpec.style || fitObj.style || 'solid';
        const curWidth = Number.isFinite(curSpec.width) ? curSpec.width : (Number.isFinite(fitObj.width) ? fitObj.width : (ser ? 1.5 : 1.25));
        const bandOn = fitObj.band !== false;
        const curBandCol = curSpec.bandColour || (fgIdx < 0 && !ser ? (fitObj.bandColour || curCol) : curCol);
        const curBandAlpha = Number.isFinite(curSpec.bandAlpha) ? curSpec.bandAlpha : (Number.isFinite(fitObj.bandAlpha) ? fitObj.bandAlpha : (ser ? 0.22 : 0.20));
        const curBandOutline = typeof curSpec.bandOutline === 'boolean' ? curSpec.bandOutline : (fitObj.bandOutline === true);
        const setFitProp = patch => setD(api, x => {
          x.fit = Object.assign({}, x.fit);
          if (fgIdx >= 0) {
            x.fit.groups = Object.assign({}, x.fit.groups);
            x.fit.groups[fgIdx] = Object.assign({}, x.fit.groups[fgIdx], patch);
          } else {
            Object.assign(x.fit, patch);
            if (x.fit.groups) {
              x.fit.groups = Object.assign({}, x.fit.groups);
              for (const k of Object.keys(x.fit.groups)) {
                x.fit.groups[k] = Object.assign({}, x.fit.groups[k]);
                for (const pk of Object.keys(patch)) delete x.fit.groups[k][pk];
              }
            }
          }
        });
        const liveFitCol = (propName) => (f, col) => {
          const q = f.panels[Math.min(api.ui.panel || 0, f.panels.length - 1)];
          q.d.fit = Object.assign({}, q.d.fit);
          if (fgIdx >= 0) {
            q.d.fit.groups = Object.assign({}, q.d.fit.groups);
            q.d.fit.groups[fgIdx] = Object.assign({}, q.d.fit.groups[fgIdx], { [propName]: col });
          } else {
            q.d.fit[propName] = col;
          }
        };
        return [
          C.head(api, N_('Trend line & band')),
          ser ? C.row(api, N_('Trend line for'), C.select(api, [['-1', N_('All trend lines')], ...ser.map((s, gi) => [String(gi), s.name || tr('Group {n}', { n: gi + 1 })])], String(fgIdx), v => { api.ui.fitGroup = Number(v) >= 0 ? Number(v) : null; api.render(); }, N_('Trend line group'))) : null,
          C.row(api, N_('Line colour'), swatches(api, curCol, v => setFitProp({ colour: v }), N_('Trend line colour'), liveFitCol('colour'))),
          C.row(api, N_('Line style'), C.seg(api, STYLES, curStyle, v => setFitProp({ style: v }))),
          C.row(api, N_('Line thickness'), C.num(api, curWidth, 'pt', { min: 0.25, max: 6, step: 0.25 }, v => setFitProp({ width: v }), N_('Trend line thickness'))),
          bandOn ? C.row(api, N_('Band colour'), swatches(api, curBandCol, v => setFitProp({ bandColour: v }), N_('Confidence band colour'), liveFitCol('bandColour'))) : null,
          bandOn ? C.row(api, N_('Band opacity'), C.num(api, Math.round(curBandAlpha * 100), '%', { min: 5, max: 80, step: 5 }, v => setFitProp({ bandAlpha: Math.round(v) / 100 }), N_('Confidence band opacity (%)'))) : null,
          bandOn ? C.row(api, N_('Band edges'), C.toggle(api, curBandOutline, v => setFitProp({ bandOutline: v }), N_('Confidence band outline'))) : null,
        ].filter(Boolean);
      })();
      const selPtBox = (() => {
        if (!selPt) return [C.head(api, N_('Individual points')), labelRow(api), pickRow(api, N_('Hide points'), 'hidden'), pickRow(api, N_('Ring points'), 'ring')];
        const [gi, ki] = selPt.key.split(':').map(Number);
        const pm = (d.marks && d.marks.points && d.marks.points[selPt.key]) || {};
        const lblVal = (d.labels && d.labels[selPt.key]) || '';
        const hasPos = !!(d.labelPos && d.labelPos[selPt.key]);
        const lblInput = C.text(api, lblVal, v => setD(api, x => {
          x.labels = Object.assign({}, x.labels);
          if (v) x.labels[selPt.key] = v.slice(0, 60);
          else {
            delete x.labels[selPt.key];
            if (x.labelPos && x.labelPos[selPt.key]) {
              x.labelPos = Object.assign({}, x.labelPos);
              delete x.labelPos[selPt.key];
              if (!Object.keys(x.labelPos).length) delete x.labelPos;
            }
          }
          if (!Object.keys(x.labels).length) delete x.labels;
        }), N_('Point label'));
        return [
          C.head(api, N_('Selected point')),
          api.h('div', { class: 'ptcard' },
            api.h('div', { class: 'ptcard-hd' },
              api.h('b', null, tr('{group}, point {n}', { group: names[gi] || tr('Group {n}', { n: gi + 1 }), n: ki + 1 })),
              api.h('button', { type: 'button', class: 'pt-clr', onclick: () => { api.ui.point = null; api.render(); } }, tr('Clear'))),
            C.row(api, N_('Point label'), lblInput),
            lblVal ? C.why(api, N_('Drag the label on the graph to move it.')) : null,
            hasPos ? C.row(api, N_('Label position'), api.h('button', { type: 'button', class: 'pk', onclick: () => setD(api, x => { if (x.labelPos) { x.labelPos = Object.assign({}, x.labelPos); delete x.labelPos[selPt.key]; if (!Object.keys(x.labelPos).length) delete x.labelPos; } }) }, tr('Reset position'))) : null,
            C.row(api, N_('Ring this point'), C.toggle(api, pm.ring === true, () => togglePt(selPt.key, 'ring'), N_('Ring this point'))),
            C.row(api, N_('Hide this point'), C.toggle(api, pm.hidden === true, () => togglePt(selPt.key, 'hidden'), N_('Hide this point')))),
        ];
      })();
      return [
        ...fitStyleSection,
        ...shapeSection,
        C.head(api, N_('Data points')),
        // Applies to (still 01): the groups picked on the graph (Ctrl or Shift for more) or from the list; none picked: all
        C.row(api, N_('Applies to'), [...(some.length ? some.map(g => api.h('span', { class: 'chip' }, dotOf(api, g), names[g] || '', api.h('button', { type: 'button', 'aria-label': tr('Take {name} away', { name: names[g] || '' }), onclick: () => unpick(g) }, '\u00d7'))) : [api.h('span', { class: 'chip' }, tr('All groups'))]),
          names.length > some.length ? C.select(api, [['', N_('Add a group')]].concat(names.map((n, g) => [String(g), n]).filter(([g]) => !some.includes(+g))), '', add, N_('Add a group')) : null], 'apl'),
        C.row(api, N_('Shape'), C.select(api, SHAPES, mk.shape || pts.shape || 'circle', v => (some.length ? setMarks(api, { shape: v }) : setD(api, x => { x.points = Object.assign({}, x.points, { shape: v }); if (x.marks && x.marks.groups) for (const g of Object.keys(x.marks.groups)) { x.marks.groups[g] = Object.assign({}, x.marks.groups[g]); delete x.marks.groups[g].shape; } })), N_('Shape'))),
        C.row(api, N_('Size'), C.num(api, some.length && Number.isFinite(mk.size) ? mk.size : st.point || 1.7, 'mm', { min: 0.4, max: 8, step: 0.1 }, v => (some.length ? setMarks(api, { size: v }) : setStyle(api, 'point', v)), N_('Size'))),
        api.h('div', { class: 'r colhd' }, api.h('span', { class: 'l' }), api.h('div', { class: 'v' }, api.h('span', { class: 'u' }, tr('See-through (%)')))),   // one header over both boxes (units in the header)
        C.row(api, N_('Fill'), [swatches(api, mk.fill, v => setMarks(api, { fill: v }), N_('Fill'), (f, col) => { const q = f.panels[Math.min(api.ui.panel || 0, f.panels.length - 1)]; q.d.marks = Object.assign({}, q.d.marks); q.d.marks.groups = Object.assign({}, q.d.marks.groups); for (const g of targets(api)) q.d.marks.groups[g] = Object.assign({}, q.d.marks.groups[g], { fill: col }); }), pct(api, Number.isFinite(mk.alpha) ? mk.alpha : Number.isFinite(pts.alpha) ? pts.alpha : Number.isFinite(st.alpha) ? st.alpha : 0.82, v => setMarks(api, { alpha: v }), N_('Fill see-through (%)'))]),
        C.row(api, N_('Outline'), [swatches(api, mk.outline, v => setMarks(api, { outline: v, outlineWidth: Number.isFinite(mk.outlineWidth) ? mk.outlineWidth : 0.5 }), N_('Outline'), (f, col) => { const q = f.panels[Math.min(api.ui.panel || 0, f.panels.length - 1)]; q.d.marks = Object.assign({}, q.d.marks); q.d.marks.groups = Object.assign({}, q.d.marks.groups); for (const g of targets(api)) q.d.marks.groups[g] = Object.assign({}, q.d.marks.groups[g], { outline: col, outlineWidth: Number.isFinite(mk.outlineWidth) ? mk.outlineWidth : 0.5 }); }), pct(api, Number.isFinite(mk.outlineAlpha) ? mk.outlineAlpha : Number.isFinite(st.alpha) ? st.alpha : 1, v => setMarks(api, { outlineAlpha: v }), N_('Outline see-through (%)'))]),
        !isXy ? C.row(api, N_('Overlap'), C.select(api, SPREADS, pts.spread || 'swarm', v => setD(api, x => { x.points = Object.assign({}, x.points, { spread: v }); }), N_('Overlap'))) : null,
        ...selPtBox,
      ].filter(Boolean);
    },
    /* the lines drawn on the graph: reference lines; lines between points tucked into an expandable advanced section */
    lines(api) {
      const links = linkRows(api);
      const hasLinks = Array.isArray(panelOf(api).d.links) && panelOf(api).d.links.length > 0;
      const adv = api.h('details', { class: 'adv-sec', open: hasLinks || api.ui.pick === 'link' ? true : null },
        api.h('summary', null, tr('Connector lines between points (optional)')),
        ...links);
      return [...refRows(api), adv];
    },
    axes(api) {
      const st = styleOf(api), p = panelOf(api), d = p.d, y = d.yAxis || {}, f = api.fig(), m = api.study.measures.find(x => x.id === p.measure), unit = m ? m.unit : '';
      const r = api.last(), it = r && r.ok ? r.items[Math.min(api.ui.panel || 0, r.items.length - 1)] : null, auto = it && it.axisNow ? it.axisNow : null;
      const setY = (k, v) => setD(api, x => { x.yAxis = Object.assign({}, x.yAxis, { [k]: v }); });
      const out = [C.row(api, N_('Axis'), C.seg(api, [['x', N_('X axis')], ['y', N_('Y axis')]], api.ui.axis, k => { api.ui.axis = k; api.render(); })),
        C.row(api, N_('Axis lines'), C.num(api, st.line || 0.75, 'pt', { min: 0.25, max: 4, step: 0.25 }, v => setStyle(api, 'line', v), N_('Axis lines')))];
      if (api.ui.axis === 'x') {
        const isContX = ['scatter', 'fit', 'curve'].includes(d.graph);
        if (isContX) {
          const x = d.xAxis || {}, xAuto = it && it.xAxisNow ? it.xAxisNow : null;
          const rel = api.study && api.study.relate, rr = rel && NS.xy && NS.xy.resolveRelate ? NS.xy.resolveRelate(d, rel) : null;
          const xUnit = rr ? (rr.xUnit || '') : '';
          const setX = (k, v) => setD(api, q => { q.xAxis = Object.assign({}, q.xAxis, { [k]: v }); });
          const xStep = Number.isFinite(x.step) ? x.step : xAuto ? xAuto.step : 1;
          const xDec = Math.max(decimalsOf(xStep), Number.isInteger(x.decimals) ? x.decimals : 0);
          const shownX = k => { const v = Number.isFinite(x[k]) ? x[k] : xAuto ? xAuto[k] : null; return v === null ? null : k === 'step' ? String(v) : v.toFixed(xDec); };
          out.push(
            C.head(api, N_('Title and numbers')),
            C.row(api, N_('x title'), [
              C.text(api, TEXTS['x-title'].get(api), v => TEXTS['x-title'].set(api, v, (d.rich || {})['x-title']), N_('x title')),
              api.h('button', { type: 'button', class: 'clr-x', title: tr('Remove X axis title'), 'aria-label': tr('Remove X axis title'), onclick: () => setD(api, q => { q.titles = Object.assign({}, q.titles, { x: '' }); }) }, '\u00d7'),
            ]),
            C.row(api, N_('Title size'), C.num(api, st.title || null, 'pt', { min: 5, max: 72, step: 0.5, empty: true }, v => setStyle(api, 'title', v), N_('Title size'))),
            C.row(api, N_('Number size'), C.num(api, st.tick || st.text || 12, 'pt', { min: 5, max: 72, step: 0.5 }, v => setStyle(api, 'tick', v), N_('Number size'))),
            C.head(api, N_('Scale')),
            C.row(api, N_('Range'), [C.num(api, shownX('from'), xUnit, { step: 'any' }, v => setX('from', v), N_('X axis start')), api.h('span', { class: 'u' }, ','), C.num(api, shownX('to'), xUnit, { step: 'any' }, v => setX('to', v), N_('X axis end'))]),
            C.row(api, N_('Major ticks'), C.num(api, shownX('step'), xUnit, { min: 0, step: 'any' }, v => { if (v > 0) setX('step', v); else api.render(); }, N_('X major ticks'))),
            C.row(api, N_('Decimals'), C.num(api, Number.isInteger(x.decimals) ? x.decimals : xAuto ? decimalsOf(xAuto.step) : 0, '', { min: 0, max: 6, step: 1 }, v => setX('decimals', Math.round(v)), N_('X decimals'))),
          );
          return out;
        }
        const g = d.groupNames || {}, sz = d.size || {};
        out.push(C.head(api, N_('Groups')),
          C.row(api, N_('Names in bold'), C.toggle(api, g.bold !== false, on => setD(api, x => { x.groupNames = Object.assign({}, x.groupNames, { bold: on }); }), N_('Names in bold'))),
          C.row(api, N_('Name size'), C.num(api, st.group || st.text || 12, 'pt', { min: 5, max: 72, step: 0.5 }, v => setStyle(api, 'group', v), N_('Name size'))),
          C.row(api, N_('x title'), [
            C.text(api, TEXTS['x-title'].get(api), v => TEXTS['x-title'].set(api, v, (d.rich || {})['x-title']), N_('x title')),
            api.h('button', { type: 'button', class: 'clr-x', title: tr('Remove X axis title'), 'aria-label': tr('Remove X axis title'), onclick: () => setD(api, x => { x.titles = Object.assign({}, x.titles, { x: '' }); }) }, '\u00d7'),
          ]),
          C.row(api, N_('Group width'), C.slider(api, sz.groupWidth || 17, 'mm', { min: 8, max: 60, step: 1 }, v => setD(api, x => { x.size = Object.assign({}, x.size, { groupWidth: v }); }), N_('Group width'), (f, v) => { const q = f.panels[Math.min(api.ui.panel || 0, f.panels.length - 1)]; q.d.size = Object.assign({}, q.d.size, { groupWidth: v }); })));
        out.push(...orderRows(api));
        if (NS.orientationAllowed(d) && (d.orientation === 'horizontal' || !NS.model.keyShown(api.fig()))) out.push(C.row(api, N_('Orientation'), C.seg(api, [['vertical', N_('Vertical')], ['horizontal', N_('Horizontal')]], d.orientation === 'horizontal' ? 'horizontal' : 'vertical', v => setD(api, x => { if (v === 'horizontal') x.orientation = 'horizontal'; else delete x.orientation; }))));
        return out;
      }
      const step = Number.isFinite(y.step) ? y.step : auto ? auto.step : 1, dec = Math.max(decimalsOf(step), Number.isInteger(y.decimals) ? y.decimals : 0);
      const shown = k => { const v = Number.isFinite(y[k]) ? y[k] : auto ? auto[k] : null; return v === null ? null : k === 'step' ? String(v) : v.toFixed(dec); };
      const others = f.panels.filter((q, i) => i !== (api.ui.panel || 0) && q.measure === p.measure).length;
      out.push(C.head(api, N_('Title and numbers')),
        C.row(api, N_('y title'), C.text(api, TEXTS['y-title'].get(api), v => TEXTS['y-title'].set(api, v, (d.rich || {})['y-title']), N_('y title'))),
        C.row(api, N_('Title size'), C.num(api, st.title || null, 'pt', { min: 5, max: 72, step: 0.5, empty: true }, v => setStyle(api, 'title', v), N_('Title size'))),
        C.row(api, N_('Number size'), C.num(api, st.tick || st.text || 12, 'pt', { min: 5, max: 72, step: 0.5 }, v => setStyle(api, 'tick', v), N_('Number size'))),
        C.head(api, N_('Scale')),
        C.row(api, N_('Range'), [C.num(api, shown('from'), unit, { step: 'any' }, v => setY('from', v), N_('Axis start')), api.h('span', { class: 'u' }, ','), C.num(api, shown('to'), unit, { step: 'any' }, v => setY('to', v), N_('Axis end'))]),
        C.row(api, N_('Major ticks'), C.num(api, shown('step'), unit, { min: 0, step: 'any' }, v => { if (v > 0) setY('step', v); else api.render(); }, N_('Major ticks'))),
        C.row(api, N_('Decimals'), C.num(api, Number.isInteger(y.decimals) ? y.decimals : auto ? decimalsOf(auto.step) : 0, '', { min: 0, max: 6, step: 1 }, v => setY('decimals', Math.round(v)), N_('Decimals'))),
        C.row(api, N_('Share y axis'), C.toggle(api, p.shareY === true && others > 0, on => api.change(() => { panelOf(api).shareY = on; for (const q of api.fig().panels) if (q.measure === p.measure) q.shareY = on; }), N_('Share y axis'), others === 0), others === 0 ? 'off' : null),
        others === 0 ? C.why(api, N_('No other panel measures {what}.'), { what: m ? m.name.toLowerCase() : '' }) : null,
        C.head(api, N_('Axis break')),
        C.row(api, N_('Break'), C.toggle(api, !!(d.yBreak && d.yBreak.on), on => setD(api, x => {
          // switched on: the axis starts at 0 and breaks from two steps above it to where the data begin (as G-3)
          const a = auto || { from: 0, to: 1, step: 0.1 }, at = Number.isFinite((x.yBreak || {}).to) ? x.yBreak.to : a.from, st0 = a.step;
          if (on && !(x.yBreak && Number.isFinite(x.yBreak.from))) x.yBreak = { from: Math.min(at / 2, Number((2 * st0).toPrecision(12))), to: at, gap: 3, style: 'slash' };
          x.yBreak = Object.assign({}, x.yBreak, { on });
          x.yAxis = Object.assign({}, x.yAxis, on ? { from: Math.min(0, x.yBreak.from), to: Number.isFinite((x.yAxis || {}).to) ? x.yAxis.to : a.to } : { from: null });
        }), N_('Break'))));
      if (NS.breakRows && d.yBreak && d.yBreak.on) out.push(...NS.breakRows(api, C, unit));
      return out;
    },
    page(api) {
      if (NS.pageViews && NS.pageViews[api.ui.view]) return NS.pageViews[api.ui.view](api, C);
      const f = api.fig(), L = f.layout, setL = (k, v) => api.change(() => { api.fig().layout[k] = v; });
      const journals = NS.model.journals(), jp = NS.model.journalOf(f);
      const NAMES = { single: N_('One column, {mm} mm'), oneHalf: N_('One and a half columns, {mm} mm'), double: N_('Two columns, {mm} mm') };
      const POSTER = { single: N_('Narrow, {mm} mm'), double: N_('Wide, {mm} mm') };   // a poster has no columns (polish, 5 Dec 2026)
      const sizes = jp ? api.F().presets.widthChoices(jp).filter(c => (/^poster/.test(jp.id) ? POSTER : NAMES)[c.key]).map(c => [String(c.mm), tr((/^poster/.test(jp.id) ? POSTER : NAMES)[c.key], { mm: c.mm })]) : [['89', N_('One column, 89 mm')], ['120', N_('One and a half columns, 120 mm')], ['183', N_('Two columns, 183 mm')]];
      const n = L.rows * L.cols, empty = n - f.panels.length, nextLetter = String.fromCharCode(65 + f.panels.length);
      const setGrid = (rows, cols) => api.change(() => { const g = api.fig(); g.layout.rows = rows; g.layout.cols = cols; if (g.panels.length > rows * cols) g.panels = g.panels.slice(0, rows * cols); });
      return [
        C.head(api, N_('Panels')),
        /* each box named (Daniel, 5 Dec 2026: "label rows and columns"; was one "Layout" row reading "1 × 2") */
        C.row(api, N_('Rows'), C.num(api, L.rows, '', { min: 1, max: 4, step: 1 }, v => setGrid(Math.round(v), L.cols), N_('Rows'))),
        C.row(api, N_('Columns'), C.num(api, L.cols, '', { min: 1, max: 4, step: 1 }, v => setGrid(L.rows, Math.round(v)), N_('Columns'))),
        /* plain words for layout.origin (brief p-marks-layout, 5 Dec 2026: "Origin 0, 0" did not say what it does): only relevant when there are 2+ panels */
        n > 1 ? C.row(api, N_('Line up axes'), C.select(api, [['common', N_('Rows and columns')], ['row', N_('Rows only')], ['free', N_('Not lined up')]], L.origin, v => setL('origin', v), N_('Line up axes')), L.lockOrigin ? 'off' : null) : null,
        n > 1 ? C.row(api, N_('Spacing'), C.num(api, L.gap, 'mm', { min: 0, max: 30, step: 1 }, v => setL('gap', v), N_('Spacing'))) : null,
        empty > 0 ? C.row(api, tr('Empty cell {letter}', { letter: nextLetter }), C.select(api, [['', N_('Leave empty')]].concat(api.study.measures.map(m => [m.id, tr('Add {measure}', { measure: api.study.own === true ? m.name : m.name.toLowerCase() })])), '', v => { if (v) api.change(() => { api.fig().panels.push({ measure: v, d: { graph: 'dots' } }); }); }, N_('Empty cell'))) : null,
        ...sameRows(api),
        C.head(api, N_('Page')),
        ...scopeRows(api),
        ...(journals.length ? [C.row(api, N_('Journal'), C.select(api, [['', N_('Tally default')]].concat(journals.map(p => [p.id, shortName(p.name), p.name])), jp ? jp.id : '', v => api.change(() => { NS.model.applyJournal(api.fig(), v); }), N_('Journal')))] : []),
        C.row(api, N_('Size'), C.select(api, sizes, String(L.width), v => setL('width', +v), N_('Size'))),
        n > 1 ? C.row(api, N_('Align panels'), C.select(api, [['origin', N_('By axes origin')], ['edges', N_('By edges')]], L.align === 'edges' ? 'edges' : 'origin', v => setL('align', v), N_('Align panels'))) : null,
        C.row(api, N_('My default'), api.h('button', { type: 'button', class: 'pk', onclick: () => saveMine(api) }, tr(N_('Save as my default')))),
        C.row(api, '', api.h('button', { type: 'button', class: 'pk', onclick: () => clearMine(api) }, tr(N_('Back to Tally default')))),
      ];
    },
    /* the caption under the figure (Axes & Labels) */
    /* under its own heading Caption (polish, 5 Dec 2026: Daniel, "move the Caption toggle ... out from under the 'Axis break' heading into its own heading"), so the row says Show, the word Caption said once */
    caption(api) { const f = api.fig(); return [C.head(api, N_('Caption')), C.row(api, N_('Show'), C.toggle(api, f.caption.show !== false, on => api.change(() => { api.fig().caption.show = on; }), N_('Caption')))]; },
    /* the key of the groups (Page & Looks) */
    key(api) {
      const f = api.fig(), rLast = api.last && api.last();
      const itLast = rLast && rLast.ok && rLast.items ? rLast.items[Math.min(api.ui.panel || 0, rLast.items.length - 1)] : null;
      const isXySeries = !!(itLast && itLast.data && Array.isArray(itLast.data.series) && itLast.data.series.length > 1);
      const shown = NS.model.keyShown(f) || (isXySeries && !(f.key && f.key.show === false && f.key.auto !== true));
      return [C.row(api, N_('Key'), C.toggle(api, shown, on => api.change(() => { const k = api.fig().key; k.show = on; k.auto = false; }), N_('Key'))), ...(shown ? keyRows(api, isXySeries) : [])];
    },
    /* the letter over each panel (Graph & Stats) */
    letters(api) {
      const f = api.fig();
      return [C.head(api, N_('Panel letters')),
        C.row(api, N_('Letters'), C.toggle(api, f.letters.on !== false, on => api.change(() => { api.fig().letters.on = on; }), N_('Letters'))),
        C.row(api, N_('Size'), C.num(api, f.letters.size || 12, 'pt', { min: 6, max: 72, step: 1 }, v => api.change(() => { api.fig().letters.size = v; }), N_('Letter size')))];
    },
  };
  /* The four tabs (Daniel, 4 Dec 2026: "Collapse the 6 sparse tabs ... into 4 full, logical tabs"). Old tab names
     (a saved page, a link such as #tab=lines) open the tab that now holds their rows: TAB_OLD. */
  const TAB_LIST = [['graph', N_('Graph')], ['points', N_('Appearance')], ['axes', N_('Axes')], ['page', N_('Layout')]];
  const TAB_OLD = { lines: 'points', caption: 'axes' };
  const looksRows = api => { const d = panelOf(api).d, st = styleOf(api); return [
    C.row(api, N_('Height'), C.num(api, (d.size && d.size.h) || 70, 'mm', { min: 30, max: 250, step: 1 }, v => setD(api, x => { x.size = Object.assign({}, x.size, { h: v }); }), N_('Height'))),
    C.row(api, N_('Text'), C.num(api, st.text || st.tick || 12, 'pt', { min: 6, max: 72, step: 0.5 }, v => api.change(() => { const f = api.fig(); f.style = NS.model.withText(f.style, v); }), N_('Text')))]; };
  const tabs = {
    graph: api => [...parts.graph(api), ...parts.letters(api), ...exploreTestsSection(api)],
    points: api => [...parts.points(api), ...parts.lines(api)],
    axes: api => [...parts.axes(api), ...parts.caption(api)],
    page: api => [...parts.page(api), ...parts.key(api), ...looksRows(api)],
    lines: api => parts.lines(api),       // the old tab names, for a page that still asks for them (tests, saved links)
    caption: api => [...parts.caption(api), ...parts.key(api), ...parts.letters(api)],
  };
  /* Several figures from one analysis (decision 10): This figure / All figures, and one y axis for the figures of a measure */
  function scopeRows(api) {
    const pg = api.page; if (pg.figures.length < 2) return [];
    const ids = pg.figures.flatMap(f => [...new Set(f.panels.map(p => p.measure))]), twice = ids.some((m, i) => ids.indexOf(m) !== i);
    return [C.row(api, N_('Apply to'), C.seg(api, [['this', N_('This figure')], ['all', N_('All figures')]], pg.scope === 'this' ? 'this' : 'all', v => api.change(() => { api.page.scope = v; }))),
      ...(twice ? [C.row(api, N_('Same y axis'), C.toggle(api, pg.sameY === true, on => api.change(() => { api.page.sameY = on; if (!on) for (const f of api.page.figures) delete f.sharedY; }), N_('Same y axis')))] : [])];
  }
  /* My default style (decision 9): the looks of this figure kept on this computer; a new figure and a figure an analysis draws start from it */
  const mineStorage = () => { try { return root.localStorage; } catch (e) { return null; } };
  function saveMine(api) {
    const m = NS.mine.capture(api.fig()), ok = m && mineStorage() && NS.mine.save(mineStorage(), m);
    api.ui.note = ok ? null : tr('This browser would not keep the default.'); api.ui.done = ok ? tr('Saved as your default style.') : null; api.render();
  }
  function clearMine(api) { NS.mine.clear(mineStorage()); api.ui.note = null; api.ui.done = tr('New figures start from the Tally default.'); api.render(); }
  const attr = (e, a) => { for (const k of Object.keys(a)) e.setAttribute(k, a[k]); return e; };
  /* The key's rows (still 05): place, each group's name in the key, text size, frame and order; for every panel. */
  function keyRows(api, isXySeries) {
    const f = api.fig(), L = f.legend || {}, setLg = (k, v) => api.change(() => { const g = api.fig(); g.legend = Object.assign({}, g.legend, { [k]: v }); });
    const groups = groupsOf(api);
    const places = isXySeries
      ? [['top', N_('Above')], ['below', N_('Below')], ['right', N_('Right')], ['inside', N_('Inside')]]
      : [['right', N_('Right')], ['below', N_('Below')], ['inside', N_('Inside')]];
    const curPlace = L.place || (isXySeries ? 'top' : 'below');
    return [
      C.row(api, N_('Place'), C.seg(api, places, curPlace, v => setLg('place', v))),
      ...groups.map((g, i) => C.row(api, [N_('Name {n}'), { n: i + 1 }], attr(C.text(api, Array.isArray(L.names) && L.names[i] ? L.names[i] : g.name, v => {
        const B = typeof g.value === 'string' ? back(api, api.study.groupCol) : null;
        api.change(() => { const lg = api.fig().legend = Object.assign({}, api.fig().legend), n = Array.isArray(lg.names) ? lg.names.slice() : []; n[i] = !B && v && v !== g.name ? v.slice(0, 60) : null; lg.names = n; });
        if (B) B.group(api.study.groupCol, g.value, v);   /* the group's name everywhere: x axis, key, tables, report; its cells keep their value */
      }, N_('Name')), { 'aria-label': tr('Name {n}', { n: i + 1 }) }))),
      C.row(api, N_('Text size'), C.num(api, L.size || (styleOf(api).tick || styleOf(api).text || 12), 'pt', { min: 5, max: 72, step: 0.5 }, v => setLg('size', v), N_('Key text size'))),
      C.row(api, N_('Frame'), C.seg(api, [['line', N_('Line')], ['none', N_('None')]], L.frame === true ? 'line' : L.frame === false ? 'none' : (isXySeries && curPlace !== 'inside' ? 'none' : 'line'), v => setLg('frame', v === 'line'))),
      C.row(api, N_('Order'), C.seg(api, [['graph', N_('As on the graph')], ['az', N_('A to Z')]], L.order === 'az' ? 'az' : 'graph', v => setLg('order', v))),
    ];
  }
  /* The rows under Break: where it is (from, to) and how it looks (gap in mm, the mark). */
  NS.breakRows = (api, C2, unit) => {
    const b = panelOf(api).d.yBreak, setB = (k, v) => setD(api, x => { x.yBreak = Object.assign({}, x.yBreak, { [k]: v }); });
    return [
      C2.row(api, N_('Where'), [C2.num(api, b.from, unit, { step: 'any' }, v => setB('from', v), N_('Break from')), api.h('span', { class: 'u' }, tr('to')), C2.num(api, b.to, unit, { step: 'any' }, v => setB('to', v), N_('Break to'))]),
      C2.row(api, N_('Gap, style'), [C2.num(api, b.gap, 'mm', { min: 1, max: 10, step: 0.5 }, v => setB('gap', v), N_('Gap')), C2.select(api, [['slash', N_('Slash')], ['zigzag', N_('Zigzag')]], b.style, v => setB('style', v), N_('Break mark'))]),
    ];
  };
  NS.tabs = Object.assign(NS.tabs || {}, tabs);
  NS.TAB_LIST = TAB_LIST;
  NS.TAB_OLD = TAB_OLD;
  NS.controls = C;
  NS.panelOf = panelOf;
  NS.points = { targets, picked, setMarks };
  NS.letterOf = letterOf;
  NS.chooseGraph = choose;
  NS.suggestTests = suggestTests;
})(typeof window !== 'undefined' ? window : globalThis);
