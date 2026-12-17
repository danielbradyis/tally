/* The sheet: header lines, data, selection, right-click menus and the column title card (screens 02 to 03c, 01b).
   All text from a file reaches the page through textContent only; nothing from a file is ever parsed as HTML. */
(function (g) {
  'use strict';
  const TS = g.TS, tr = TS.tr, S = TS.sel, C = TS.csv;
  const LINES = ['name', 'what', 'unit', 'holds'];
  const HOLDS = ['code', 'sex', 'group', 'measure'];
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function letters(c) { let s = ''; c++; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; }

  function Sheet(host, hooks) {
    let cols = [], rows = [], numeric = [];
    let sel = S.none(), mode = 'one', prevMode = null, drag = null;
    const show = { name: true, what: true, unit: true, holds: true, letters: false, numbers: false };
    let tbl = null, tds = [], hcells = [], rns = [], cnt = null, modeEls = {}, menu = null, card = null, menuKind = '', subOpen = false;

    const nrows = () => rows.length, ncols = () => cols.length;
    const worms = () => cols.some(c => c.holds === 'code');
    const noun = n => tr('stats.noun.' + (worms() ? 'worm' : 'row') + (n === 1 ? '' : 's'));
    const colName = c => (cols[c] && cols[c].name !== '' ? cols[c].name : tr('stats.col.n', { n: c + 1 }));
    const isBlank = (r, c) => C.isBlank(rows[r][c]);

    function load(table, meta) {
      cols = table.header.map((h, i) => {
        const name = h.trim() === '' ? tr('stats.col.n', { n: i + 1 }) : h;
        const m = (meta && meta[name]) || {};
        return { name, what: m.what || '', unit: m.unit || '', holds: m.holds || '', lab: { name: true, what: false, unit: true } };
      });
      rows = table.rows; numeric = cols.map((_, c) => C.numericColumn(rows, c));
      sel = S.none(); mode = 'one'; closeMenu(); closeCard(); build();
    }

    /* ---------- drawing ---------- */
    function build() {
      host.replaceChildren();
      const bar = el('div', 'modes');
      bar.appendChild(el('span', '', tr('stats.sel.label') + ' '));
      const ms = [['one', 'stats.sel.one'], ['block', 'stats.sel.block'], ['cells', 'stats.sel.cells'], ['col', 'stats.sel.col'], ['row', 'stats.sel.row']];
      modeEls = {};
      ms.forEach(([id, w], i) => {
        if (i) { bar.appendChild(document.createTextNode(' ')); bar.appendChild(el('span', 'dot', '·')); bar.appendChild(document.createTextNode(' ')); }
        const m = el('span', 'm', tr(w)); m.setAttribute('role', 'button'); m.tabIndex = 0; m.dataset.mode = id; modeEls[id] = m; bar.appendChild(m);
      });
      cnt = el('span', 'cnt'); cnt.setAttribute('aria-live', 'polite'); bar.appendChild(cnt);
      host.appendChild(bar);

      tbl = el('table', 'hs' + (menu && menuKind === 'header' ? ' hdrmenu' : '')); tbl.setAttribute('role', 'grid');
      const thead = el('thead'); const vis = LINES.filter(k => show[k]);
      const nlines = Math.max(vis.length, 1);
      hcells = cols.map(() => []);
      if (!vis.length) {
        const tr0 = el('tr', 'p-none'); tr0.appendChild(el('th', 'pl'));
        cols.forEach((_, c) => { const th = el('th', 'hc'); th.dataset.c = c; th.dataset.line = 'none'; if (show.letters) th.appendChild(el('i', 'cl', letters(c))); hcells[c].push(th); tr0.appendChild(th); });
        thead.appendChild(tr0);
      } else vis.forEach((k, li) => {
        const tr1 = el('tr', 'p' + LINES.indexOf(k) + (li === 0 ? ' first' : ''));
        const pl = el('th', 'pl', tr('stats.hdr.' + k)); pl.dataset.line = k; tr1.appendChild(pl);
        cols.forEach((col, c) => {
          const th = el('th', 'hc'); th.dataset.c = c; th.dataset.line = k;
          if (li === 0 && show.letters) th.appendChild(el('i', 'cl', letters(c)));
          let t = '';
          if (k === 'name') t = colName(c); else if (k === 'what') t = col.what; else if (k === 'unit') t = col.unit; else if (k === 'holds') t = col.holds ? tr('stats.holds.' + col.holds) : '';
          th.appendChild(document.createTextNode(t)); hcells[c].push(th); tr1.appendChild(th);
        });
        if (li === 0) { const add = el('th', 'add'); add.rowSpan = nlines; add.setAttribute('aria-hidden', 'true'); add.appendChild(el('span', '', '+')); tr1.appendChild(add); }
        thead.appendChild(tr1);
      });
      tbl.appendChild(thead);
      const tb = el('tbody'); tds = []; rns = [];
      rows.forEach((row, r) => {
        const trr = el('tr'); const rn = el('th', 'rn', show.numbers ? String(r + 1) : ''); rn.dataset.r = r; rns.push(rn); trr.appendChild(rn);
        tds[r] = row.map((v, c) => { const td = el('td', numeric[c] ? 'num' : '', v); td.dataset.r = r; td.dataset.c = c; trr.appendChild(td); return td; });
        tb.appendChild(trr);
      });
      tbl.appendChild(tb);
      const wrap = el('div', 'gridwrap'); wrap.appendChild(tbl); host.appendChild(wrap);
      paint();
    }

    function paint() {
      const nr = nrows(), nc = ncols();
      const bare = sel.cells.size === 1 && (() => { const [r, c] = S.cellList(sel)[0]; return isBlank(r, c); })();
      for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
        const e = S.edges(sel, r, c, nr, nc); let cls = numeric[c] ? 'num' : '';
        if (e) cls += (bare ? ' bare' : '') + ' lit' + (e.l ? ' el' : '') + (e.r ? ' er' : '') + (e.t ? ' et' : '') + (e.b ? ' eb' : '');
        if (tds[r][c].className !== cls) tds[r][c].className = cls;
      }
      for (let c = 0; c < nc; c++) hcells[c].forEach((th, i) => {
        th.className = 'hc' + (sel.hdr.has(c) ? ' lit el er' + (i === 0 ? ' et' : '') : '');
      });
      const shown = sel.kind === 'col' ? 'col' : sel.kind === 'row' ? 'row' : mode;
      for (const k in modeEls) { modeEls[k].className = 'm' + (k === shown ? ' on' : ''); modeEls[k].setAttribute('aria-pressed', k === shown ? 'true' : 'false'); }
      const n = S.count(sel); let t = '';
      if (n) {
        t = tr('stats.count.' + (worms() ? 'worm' : 'row') + (n === 1 ? '' : 's'), { n });
        if (sel.kind === 'col') t += tr('stats.count.col', { name: colName([...sel.hdr][0]) });
      }
      cnt.textContent = t;
    }

    function setSel(s) { sel = s; paint(); }
    function setMode(m) { mode = m; paint(); }

    /* ---------- selection by mouse ---------- */
    const cellOf = t => { const td = t.closest && t.closest('td[data-r]'); return td && host.contains(td) ? { r: +td.dataset.r, c: +td.dataset.c } : null; };
    function pick(r, c, e) {
      if (e.ctrlKey || e.metaKey) { setSel(S.toggle(sel, r, c)); return; }
      if (e.shiftKey) { setSel(S.block(sel.anchor ? sel : S.single(r, c), r, c)); return; }
      if (mode === 'cells') { setSel(S.toggle(sel, r, c)); return; }
      if (mode === 'col') { setSel(S.column(c, nrows())); return; }
      if (mode === 'row') { setSel(S.row(r, ncols())); return; }
      setSel(S.single(r, c)); drag = { r, c };
    }
    host.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      closeMenu();
      const hc = e.target.closest('th.hc'), rn = e.target.closest('th.rn');
      if (hc && host.contains(hc)) { setSel(S.column(+hc.dataset.c, nrows())); return; }
      if (rn && host.contains(rn)) { setSel(S.row(+rn.dataset.r, ncols())); return; }
      const m = e.target.closest('.m'); if (m && host.contains(m)) { setMode(m.dataset.mode); return; }
      const p = cellOf(e.target); if (p) { e.preventDefault(); pick(p.r, p.c, e); }
    });
    host.addEventListener('mouseover', e => {
      if (!drag) return; const p = cellOf(e.target); if (!p) return;
      sel = S.block(S.single(drag.r, drag.c), p.r, p.c); paint();
    });
    const onUp = () => { drag = null; };
    g.addEventListener('mouseup', onUp);
    host.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('m')) { e.preventDefault(); setMode(e.target.dataset.mode); } });

    /* ---------- menus ---------- */
    function closeMenu() { if (menu) { menu.remove(); menu = null; subOpen = false; if (tbl) tbl.classList.remove('hdrmenu'); } }
    function closeCard() { if (card) { card.remove(); card = null; } }
    function item(parent, text, o) {
      o = o || {}; const d = el('div', 'mi'); d.appendChild(el('span', '', text));
      if (o.chev) d.appendChild(el('i', 'chv'));
      if (o.fn) { d.addEventListener('click', o.fn); d.setAttribute('role', 'menuitem'); } else d.setAttribute('aria-disabled', 'true');
      parent.appendChild(d); return d;
    }
    const rule = p => p.appendChild(el('hr'));

    function copySel() {
      const lines = S.rows(sel).map(r => S.cols(sel).filter(c => S.has(sel, r, c)).map(c => C.clipCell(rows[r][c])).join('\t'));
      const text = lines.join('\n');
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {}); } catch (e) { /* no clipboard: nothing to do */ }
      return text;
    }

    function openMenu(kind) {
      closeMenu(); closeCard(); menuKind = kind;
      const m = el('div', 'float ctx'); m.setAttribute('role', 'menu');
      const n = S.count(sel);
      const head = txt => m.appendChild(el('div', 'hd', txt));
      if (kind === 'header') {
        m.classList.add('hide'); head(tr('stats.hdr.menu'));
        const mk = k => { const d = el('div', 'mi'); d.setAttribute('role', 'menuitemcheckbox'); const tk = el('i', 'tk' + (show[k] ? ' on' : '')); d.appendChild(tk); d.appendChild(el('span', '', tr(k === 'letters' || k === 'numbers' ? 'stats.hdr.' + k : 'stats.hdr.' + k))); d.dataset.k = k; d.setAttribute('aria-checked', show[k] ? 'true' : 'false');
          d.addEventListener('click', () => { show[k] = !show[k]; build(); tk.className = 'tk' + (show[k] ? ' on' : ''); d.setAttribute('aria-checked', show[k] ? 'true' : 'false'); });
          m.appendChild(d); };
        ['name', 'what', 'unit', 'holds', 'letters', 'numbers'].forEach(mk); rule(m);
        const all = el('div', 'mi'); all.appendChild(el('i', 'tk sp')); all.appendChild(el('span', '', tr('stats.hdr.all')));
        all.addEventListener('click', () => { for (const k in show) show[k] = true; build(); openMenu('header'); }); m.appendChild(all);
      } else if (kind === 'blank') {
        m.classList.add('blank'); m.appendChild(el('h3', '', tr('stats.menu.blank.h')));
        ['died', 'welfare', 'lost', 'removed', 'other', 'unknown'].forEach(k => item(m, tr('stats.menu.blank.' + k)));
      } else if (kind === 'one') {
        const [r, c] = S.cellList(sel)[0];
        head(tr('stats.menu.head.n', { n, nouns: noun(n) }));
        if (numeric[c] && !isBlank(r, c)) item(m, tr('stats.menu.cell.change'));
        item(m, tr('stats.menu.cell.lock')); item(m, tr('stats.menu.cell.leave'), { chev: true }); rule(m);
        item(m, tr('stats.menu.cell.note')); item(m, tr('stats.menu.cell.copy'), { fn: () => { copySel(); closeMenu(); } });
        item(m, tr('stats.menu.cell.show')); item(m, tr('stats.menu.cell.changes'));
      } else if (kind === 'many') {
        head(tr('stats.menu.head.n', { n, nouns: noun(n) }));
        item(m, tr('stats.menu.many.kept'), { chev: true }); item(m, tr('stats.menu.many.started'), { chev: true });
        item(m, tr('stats.menu.many.clones')); item(m, tr('stats.menu.many.related'), { chev: true }); item(m, tr('stats.menu.many.leave'), { chev: true }); rule(m);
        item(m, tr('stats.menu.cell.note')); item(m, tr('stats.menu.cell.copy'), { fn: () => { copySel(); closeMenu(); } }); item(m, tr('stats.menu.cell.show'));
      } else if (kind === 'oneRow') {
        head(tr('stats.menu.head.n', { n, nouns: noun(n) }));
        item(m, tr('stats.menu.oneRow.repeat')); item(m, tr('stats.menu.many.leave'), { chev: true }); rule(m);
        item(m, tr('stats.menu.cell.note')); item(m, tr('stats.menu.cell.copy'), { fn: () => { copySel(); closeMenu(); } });
      } else if (kind === 'row') {
        head(tr('stats.menu.head.n', { n, nouns: noun(n) }));
        item(m, tr('stats.menu.row.add')); item(m, tr('stats.menu.row.leave'), { chev: true }); rule(m);
        item(m, tr('stats.menu.row.note')); item(m, tr('stats.menu.row.copy'), { fn: () => { copySel(); closeMenu(); } });
        item(m, tr('stats.menu.row.show')); item(m, tr('stats.menu.row.delete'));
      } else if (kind === 'col') {
        const c = [...sel.hdr][0];
        head(tr('stats.menu.col.h', { name: colName(c), n: nrows(), nouns: noun(nrows()) }));
        item(m, tr('stats.menu.col.rename'), { fn: () => openCard(c, 'name') });
        item(m, tr('stats.menu.col.unit'), { fn: () => openCard(c, 'unit') });
        const hd = item(m, tr('stats.menu.col.holds'), { chev: true, fn: () => { subOpen = !subOpen; sub.hidden = !subOpen; hd.classList.toggle('open', subOpen); } });
        const sub = el('div', 'sub'); sub.hidden = true;
        HOLDS.forEach(id => { const d = el('div', 'mi'); d.setAttribute('role', 'menuitemradio'); const tk = el('i', 'tk' + (cols[c].holds === id ? ' on' : '')); d.appendChild(tk); d.appendChild(el('span', '', tr('stats.holds.' + id)));
          d.setAttribute('aria-checked', cols[c].holds === id ? 'true' : 'false');
          d.addEventListener('click', e => { e.stopPropagation(); cols[c].holds = cols[c].holds === id ? '' : id; build(); sub.querySelectorAll('.tk').forEach((t, i) => { t.className = 'tk' + (cols[c].holds === HOLDS[i] ? ' on' : ''); }); }); sub.appendChild(d); });
        m.appendChild(sub); rule(m);
        item(m, tr('stats.menu.col.fill')); item(m, tr('stats.menu.col.sort')); item(m, tr('stats.menu.col.add'));
        item(m, tr('stats.menu.col.leave'), { chev: true }); item(m, tr('stats.menu.col.copy'), { fn: () => { copySel(); closeMenu(); } });
      }
      document.body.appendChild(m); menu = m; if (kind === 'header' && tbl) tbl.classList.add('hdrmenu');
    }

    /* the menu a right-click, the Menu key or Shift+F10 opens for the current selection */
    function menuForSelection() {
      const k = S.menuKind(sel);
      if (k === 'none') { openMenu('header'); return; }
      if (k === 'one') { const [r, c] = S.cellList(sel)[0]; openMenu(isBlank(r, c) ? 'blank' : 'one'); return; }
      openMenu(k);
    }
    host.addEventListener('contextmenu', e => {
      e.preventDefault();
      const hc = e.target.closest('th.hc'), rn = e.target.closest('th.rn'), pl = e.target.closest('th.pl, th.add');
      if (hc) {
        if (hc.dataset.line === 'name') { const c = +hc.dataset.c; if (!sel.hdr.has(c) || sel.kind !== 'col') setSel(S.column(c, nrows())); openMenu('col'); }
        else openMenu('header');
        return;
      }
      if (pl) { openMenu('header'); return; }
      if (rn) { const r = +rn.dataset.r; if (!(sel.kind === 'row' && S.has(sel, r, 0))) setSel(S.row(r, ncols())); openMenu('row'); return; }
      const p = cellOf(e.target);
      if (p) {
        if (!S.has(sel, p.r, p.c)) setSel(mode === 'col' ? S.column(p.c, nrows()) : mode === 'row' ? S.row(p.r, ncols()) : S.single(p.r, p.c));
        menuForSelection();
      }
    });
    const onDown = e => {
      if (menu && !menu.contains(e.target)) closeMenu();
      if (card && !card.contains(e.target) && !(host.contains(e.target) && e.target.closest('.hc'))) closeCard();
    };
    document.addEventListener('mousedown', onDown);

    /* ---------- the column title card (01b) ---------- */
    function labelText(c) {
      const k = cols[c]; let t = colName(c);
      if (!k.lab.name) t = '';
      if (k.lab.what && k.what) t += (t ? ' ' : '') + k.what;
      if (k.lab.unit && k.unit) t += (t ? ' ' : '') + '(' + k.unit + ')';
      return t;
    }
    function openCard(c, focus) {
      closeMenu(); closeCard();
      const d = el('div', 'float card'); d.setAttribute('role', 'dialog');
      d.appendChild(el('h3', '', tr('stats.card.hn', { name: colName(c) })));
      const cap = el('div', 'cap', tr('stats.card.fields')); cap.appendChild(el('b', 'inl', tr('stats.card.use'))); d.appendChild(cap);
      const prev = el('div', 'prev'); const refresh = () => { prev.textContent = labelText(c); };
      const rowOf = (key, label, field) => {
        const fr = el('div', 'frow'); fr.appendChild(el('span', '', label));
        const inp = el('input', 'field'); inp.type = 'text'; inp.value = field === 'name' ? cols[c].name : cols[c][field]; inp.maxLength = 200; inp.setAttribute('aria-label', label);
        inp.addEventListener('input', () => { cols[c][field] = inp.value; build(); d.firstChild.textContent = tr('stats.card.hn', { name: colName(c) }); refresh(); });
        fr.appendChild(inp);
        const tg = el('i', 'tg' + (cols[c].lab[key] ? ' on' : '')); tg.setAttribute('role', 'switch'); tg.tabIndex = 0; tg.setAttribute('aria-checked', cols[c].lab[key] ? 'true' : 'false'); tg.setAttribute('aria-label', tr('stats.card.use') + ': ' + label);
        const flip = () => { cols[c].lab[key] = !cols[c].lab[key]; tg.className = 'tg' + (cols[c].lab[key] ? ' on' : ''); tg.setAttribute('aria-checked', cols[c].lab[key] ? 'true' : 'false'); refresh(); };
        tg.addEventListener('click', flip); tg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
        fr.appendChild(tg); d.appendChild(fr); return inp;
      };
      const inputs = { name: rowOf('name', tr('stats.card.name'), 'name'), what: rowOf('what', tr('stats.card.measure'), 'what'), unit: rowOf('unit', tr('stats.card.unit'), 'unit') };
      d.appendChild(el('div', 'cap', tr('stats.card.label'))); refresh(); d.appendChild(prev);
      document.body.appendChild(d); card = d; inputs[focus || 'name'].focus();
    }

    /* ---------- keyboard ---------- */
    function onKey(e) {
      if (!hooks.visible()) return;
      const inField = e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
      if (e.key === 'Escape') { if (menu || card) { closeMenu(); closeCard(); } else setSel(S.none()); return; }
      if (inField) return;
      const nr = nrows(), nc = ncols(); let s = null;
      const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (arrows[e.key]) {
        e.preventDefault(); closeMenu(); const [dr, dc] = arrows[e.key];
        if (e.ctrlKey || e.metaKey) { const a = sel.active || { r: 0, c: 0 }; const r = dr < 0 ? 0 : dr > 0 ? nr - 1 : a.r, c = dc < 0 ? 0 : dc > 0 ? nc - 1 : a.c; s = e.shiftKey && sel.active ? S.block(sel.kind === 'cell' ? sel : S.single(a.r, a.c), r, c) : S.single(r, c); }
        else if (sel.kind === 'col' && dc) { const c = Math.max(0, Math.min(nc - 1, [...sel.hdr][0] + dc)); s = S.column(c, nr); }
        else if (sel.kind === 'row' && dr) { const r = Math.max(0, Math.min(nr - 1, S.rows(sel)[0] + dr)); s = S.row(r, nc); }
        else if (sel.kind === 'col' || sel.kind === 'row') s = sel;
        else s = S.move(sel, dr, dc, nr, nc, e.shiftKey);
        setSel(s); return;
      }
      if (e.key === ' ' && (e.ctrlKey || e.metaKey) && sel.active) { e.preventDefault(); setSel(S.column(sel.active.c, nr)); return; }
      if (e.key === ' ' && e.shiftKey && sel.active) { e.preventDefault(); setSel(S.row(sel.active.r, nc)); return; }
      if (e.key === 'F8' && e.shiftKey) { e.preventDefault(); if (mode === 'cells') { mode = prevMode || 'one'; prevMode = null; } else { prevMode = mode; mode = 'cells'; } paint(); return; }
      if ((e.key === 'a' || e.key === 'A') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); setSel(S.all(nr, nc)); return; }
      if ((e.key === 'c' || e.key === 'C') && (e.ctrlKey || e.metaKey) && sel.cells.size) { copySel(); return; }
      if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); menuForSelection(); return; }
    }
    document.addEventListener('keydown', onKey);

    return {
      load, build, setSel, setMode, closeMenu, closeCard, openMenu,
      get state() { return { cols, rows, sel, mode, show }; },
      destroy() { closeMenu(); closeCard(); document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); g.removeEventListener('mouseup', onUp); host.replaceChildren(); }
    };
  }
  TS.Sheet = Sheet;
})(typeof window !== 'undefined' ? window : globalThis);
