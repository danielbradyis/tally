/* Oscail field chooser: the question "Which field of research do you work in?" as a tree of two levels under three domains
   (domain > panel > study), with a search box, tick boxes and several ticks allowed. One copy for every program that asks a field
   (Tally, Foli, Ori, Ome); Tally packs it into both its pages (build.mjs, build-stats.mjs).
   It draws and reads the keyboard and nothing else: the tree is data (field-tree.json, made by make-field-tree.mjs), every word goes
   through the host's tr(), and the host keeps the ticks (it is told after each change) and owns Choose, Next and Skip.
   OscailFieldChooser.create({ tree, tr, ticked, hasPack, onChange, onEscape, open, only, single, neutral, doc }) -> { el, ticked, setTicked, focus }
     tree     the data: { v: 1, domains: [{ id, name, panels: [{ id, name, studies: [{ id, name }], words }] }] }
     tr       the host's tr(text, vars); English is the key
     ticked   ids ticked when it opens, in the order they were ticked (the first is the primary field); any domain, panel or study
     hasPack  (study id) -> the word list this build has for it, or null; a study that has one carries data-fieldpack and class ans
     onChange (ids in tick order) after every tick
     onEscape Escape in the chooser (the host's Skip)
     open     'ready': also open every branch that holds a study with a word list; otherwise only the branches of the ticks are open
     only     [study ids]: a short list of just these rows, in this order, with no search and no tree
     single   one tick at a time (a tick replaces the last)
     neutral  { id, name, note, pack }: one more row at the end ("Something else"); it may be ticked like a study
   Tree roles: role=tree, treeitem with aria-level, aria-expanded (rows that open) and aria-checked. Keys: Up and Down move, Right opens
   or goes to the first child, Left closes or goes to the parent, Home and End, Space ticks, Enter opens a row that opens and ticks any
   other, Escape is onEscape, a letter goes to the search box. A click on a row that opens, opens it; on its box, or on any other row, it ticks.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const SVGNS = 'http://www.w3.org/2000/svg';
  const ICON = { right: 'M9 5l7 7-7 7', down: 'M5 9l7 7 7-7', tick: 'M5 12.5l4.5 4.5L19 7.5', x: 'M7 7l10 10M17 7L7 17', mag: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 1 0 0-12zM15 15l5 5' };
  /* the words of the chooser itself; every other word it shows is a name in the tree */
  const UI_WORDS = ['Search for your field', 'add another if necessary - your primary field first', 'Fields of research', 'Ticked fields', 'Remove {name}', '1 result', '{n} results', 'No result'];

  /* the tree as nodes: { id, kind, name, parent, kids, words } */
  function model(tree) {
    const nodes = new Map(), top = [];
    const add = (id, kind, name, parent, words) => { const n = { id, kind, name, parent, kids: [], words: words || [] }; nodes.set(id, n); (parent ? parent.kids : top).push(n); return n; };
    if (tree && tree.v === 1 && Array.isArray(tree.domains)) for (const d of tree.domains) {
      const dn = add(d.id, 'domain', d.name, null);
      for (const p of d.panels) { const pn = add(p.id, 'panel', p.name, dn, p.words); for (const s of p.studies) add(s.id, 'study', s.name, pn); }
    }
    return { nodes, top };
  }
  /* every English word the chooser can show, for the translation list: { ui, names, hidden } */
  function words(tree) {
    const M = model(tree), names = [], hidden = [];
    for (const n of M.nodes.values()) { names.push(n.name); for (const w of n.words) hidden.push(w); }
    return { ui: UI_WORDS.slice(), names, hidden };
  }

  function create(o) {
    const doc = o.doc || root.document, tr = o.tr || (s => String(s)), M = model(o.tree), hasPack = o.hasPack || (() => null);
    const single = !!o.single, only = Array.isArray(o.only) ? o.only : null, extra = o.neutral ? { id: o.neutral.id, kind: 'extra', name: o.neutral.name, note: o.neutral.note, pack: o.neutral.pack, kids: [], words: [] } : null;
    const nodeOf = id => (extra && id === extra.id ? extra : M.nodes.get(id) || null);
    const h = (tag, attrs, ...kids) => {
      const e = doc.createElement(tag);
      for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined || v === false) continue; if (k === 'text') e.textContent = v; else e.setAttribute(k, v === true ? '' : v); }
      for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k);
      return e;
    };
    const icon = (name, cls) => { const s = doc.createElementNS(SVGNS, 'svg'), p = doc.createElementNS(SVGNS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); p.setAttribute('d', ICON[name]); s.append(p); return s; };

    let ticks = [], query = '', active = null;
    const opened = new Set();
    for (const id of o.ticked || []) if (nodeOf(id) && !ticks.includes(id)) ticks.push(id);
    if (single) ticks = ticks.slice(0, 1);
    const openPath = n => { for (let p = n.parent; p; p = p.parent) opened.add(p.id); };   // the branches that hold a row stay open
    for (const id of ticks) { const n = nodeOf(id); if (n) openPath(n); }
    if (o.open === 'ready') for (const n of M.nodes.values()) if (n.kind === 'study' && hasPack(n.id)) openPath(n);

    /* the rows now shown: [{ n, level, words }] */
    const T = s => tr(String(s));
    const tokens = () => query.toLowerCase().split(/\s+/).filter(Boolean);
    function rows() {
      const out = [];
      if (query) {
        const ts = tokens(), has = s => ts.every(t => T(s).toLowerCase().includes(t));
        for (const d of M.top) for (const p of d.kids) {
          if (has(p.name)) out.push({ n: p, level: 1 });
          else { const w = p.words.filter(has); if (w.length) out.push({ n: p, level: 1, words: w.slice(0, 3) }); }   // a group name leads to its panel
          for (const s of p.kids) if (has(s.name)) out.push({ n: s, level: 1 });
        }
        if (extra && has(extra.name)) out.push({ n: extra, level: 1 });
      } else if (only) {
        for (const id of only) if (M.nodes.has(id)) out.push({ n: M.nodes.get(id), level: 1 });
        if (extra) out.push({ n: extra, level: 1 });
      } else {
        const walk = (list, level) => { for (const n of list) { out.push({ n, level }); if (n.kids.length && opened.has(n.id)) walk(n.kids, level + 1); } };
        walk(M.top, 1); if (extra) out.push({ n: extra, level: 1 });
      }
      return out;
    }

    const input = h('input', { type: 'text', class: 'fq', role: 'searchbox', 'aria-label': T('Search for your field'), autocomplete: 'off', spellcheck: 'false', maxlength: '80' });
    const count = h('p', { class: 'fcount', role: 'status', 'aria-live': 'polite' });
    const chips = h('div', { class: 'fchips', role: 'group', 'aria-label': T('Ticked fields') });
    const list = h('div', { class: 'ftree', role: 'tree', 'aria-multiselectable': 'true', 'aria-label': T('Fields of research') });
    const el = h('div', { class: 'fchooser' }, only ? null : h('div', { class: 'fsearch' }, icon('mag', 'mag'), input), only ? null : count, only ? null : chips, list);
    let shown = [];

    /* a name with the typed words marked */
    function marked(text) {
      const s = T(text), ts = tokens(); if (!ts.length) return [s];
      const re = new RegExp(ts.map(t => t.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')).join('|'), 'gi'), out = []; let at = 0, m;
      while ((m = re.exec(s))) { if (m.index > at) out.push(s.slice(at, m.index)); out.push(h('b', { class: 'hit', text: m[0] })); at = m.index + m[0].length; if (!m[0]) re.lastIndex++; }
      if (at < s.length) out.push(s.slice(at));
      return out;
    }
    function item(r) {
      const n = r.n, on = ticks.includes(n.id), opens = !query && !only && n.kids.length > 0, isOpen = opens && opened.has(n.id);
      const pk = n.kind === 'study' ? hasPack(n.id) : n.kind === 'extra' ? n.pack || null : null;
      const li = h('div', { class: 'fn fn-' + n.kind + (on ? ' on' : '') + (pk ? ' ans' + (on ? ' on' : '') : ''), role: 'treeitem', 'aria-level': r.level, 'aria-checked': String(on), 'aria-expanded': opens ? String(isOpen) : null, 'data-id': n.id, 'data-fieldpack': pk || null, tabindex: n.id === active ? '0' : '-1' });
      const row = h('div', { class: 'frow' }, h('i', { class: 'bx' + (on ? ' on' : '') }, on ? icon('tick') : null));
      if (n.kind === 'extra') row.append(h('span', { class: 'nm', text: T(n.name) }), n.note ? h('span', { class: 'onote', text: T(n.note) }) : null);
      else {
        row.append(h('span', { class: 'nm' }, marked(n.name)));
        if (r.words) row.append(h('span', { class: 'mw' }, '· ', r.words.map((w, i) => [i ? ', ' : '', h('span', { class: 'gw' }, marked(w))]).flat()));
        if (opens) row.append(icon(isOpen ? 'down' : 'right', 'chev'));
      }
      li.append(row);
      if (isOpen) li.append(h('div', { class: 'fkids', role: 'group' }, n.kids.map(k => item({ n: k, level: r.level + 1 }))));
      return li;
    }
    function draw() {
      const had = list.contains(doc.activeElement);
      shown = rows();
      if (!shown.some(r => r.n.id === active)) active = (shown.find(r => ticks.includes(r.n.id)) || shown[0] || { n: { id: null } }).n.id;
      list.replaceChildren(...shown.filter(r => r.level === 1).map(item));   // the rows below an open row are drawn inside it
      if (query) count.textContent = shown.length === 0 ? T('No result') : shown.length === 1 ? T('1 result') : tr('{n} results', { n: shown.length }); else count.textContent = '';
      input.setAttribute('placeholder', T(ticks.length ? 'add another if necessary - your primary field first' : 'Search for your field'));
      chips.replaceChildren(...ticks.map(id => { const n = nodeOf(id); return h('button', { type: 'button', class: 'fchip' + (id === ticks[0] ? ' first' : ''), 'data-chip': id, 'aria-label': tr('Remove {name}', { name: T(n.name) }) }, h('span', { text: T(n.name) }), icon('x')); }));
      chips.hidden = !ticks.length || !!only;
      if (had) focusRow(active);
    }
    function focusRow(id) { const e = list.querySelector('[data-id="' + String(id).replace(/["\\]/g, '') + '"]'); if (e) e.focus(); }
    function toggleTick(id) {
      const on = ticks.includes(id);
      ticks = single ? (on ? [] : [id]) : on ? ticks.filter(x => x !== id) : ticks.concat(id);
      if (!on) openPath(nodeOf(id));   // a ticked row can be found again when the search is cleared
      draw(); if (o.onChange) o.onChange(ticks.slice());
    }
    function toggleOpen(id, want) { if (want === undefined ? opened.has(id) : !want) opened.delete(id); else opened.add(id); draw(); }

    list.addEventListener('click', e => {
      const li = e.target.closest('[role=treeitem]'); if (!li || !list.contains(li) || e.target.getAttribute('role') === 'group') return;   // anywhere on a row; the space round the rows below an open row is not a row
      const id = li.getAttribute('data-id'), n = nodeOf(id); if (!n) return;
      active = id;
      if (!e.target.closest('.bx') && !query && !only && n.kids.length) toggleOpen(id); else toggleTick(id);
      focusRow(id);
    });
    chips.addEventListener('click', e => { const b = e.target.closest('.fchip'); if (b) { toggleTick(b.getAttribute('data-chip')); input.focus(); } });
    input.addEventListener('input', () => { query = input.value.trim(); draw(); });
    list.addEventListener('focusin', e => { const li = e.target.closest('[role=treeitem]'); if (li && li.parentElement) { const id = li.getAttribute('data-id'); if (id !== active) { const old = list.querySelector('[tabindex="0"]'); if (old) old.setAttribute('tabindex', '-1'); li.setAttribute('tabindex', '0'); active = id; } } });
    el.addEventListener('keydown', e => {
      if (e.key === 'Escape') { if (o.onEscape) { e.preventDefault(); e.stopPropagation(); o.onEscape(); } return; }
      if (e.target === input) { if (e.key === 'ArrowDown' && shown.length) { e.preventDefault(); focusRow(active || shown[0].n.id); } return; }
      const li = e.target.closest && e.target.closest('[role=treeitem]'); if (!li || !list.contains(li) || e.ctrlKey || e.metaKey || e.altKey) return;
      const id = li.getAttribute('data-id'), n = nodeOf(id), flat = [...list.querySelectorAll('[role=treeitem]')], at = flat.indexOf(li);
      const go = t => { if (t) { e.preventDefault(); t.focus(); } };
      const opens = !query && !only && n && n.kids.length > 0, isOpen = opens && opened.has(id);
      if (e.key === 'ArrowDown') go(flat[at + 1]);
      else if (e.key === 'ArrowUp') { if (at === 0 && !only) go(input); else go(flat[at - 1]); }
      else if (e.key === 'Home') go(flat[0]);
      else if (e.key === 'End') go(flat[flat.length - 1]);
      else if (e.key === 'ArrowRight') { if (opens && !isOpen) { e.preventDefault(); toggleOpen(id, true); focusRow(id); } else if (isOpen) go(li.querySelector('[role=treeitem]')); }
      else if (e.key === 'ArrowLeft') { if (isOpen) { e.preventDefault(); toggleOpen(id, false); focusRow(id); } else if (n && n.parent && !query && !only) go(list.querySelector('[data-id="' + n.parent.id + '"]')); }
      else if (e.key === ' ') { e.preventDefault(); toggleTick(id); focusRow(id); }
      else if (e.key === 'Enter') { e.preventDefault(); if (opens) { toggleOpen(id); focusRow(id); } else { toggleTick(id); focusRow(id); } }
      else if (e.key.length === 1 && !only) input.focus();   // a letter is the start of a search
    });
    draw();
    return {
      el, ticked: () => ticks.slice(), focus: () => { if (only) focusRow(active); else input.focus(); },
      setTicked: ids => { ticks = []; for (const id of ids) if (nodeOf(id) && !ticks.includes(id)) ticks.push(id); if (single) ticks = ticks.slice(0, 1); for (const id of ticks) openPath(nodeOf(id)); draw(); },
    };
  }
  root.OscailFieldChooser = { create, words, UI_WORDS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
