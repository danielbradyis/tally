/* Tally's one-page sheet of a test (Oscail Office; job info-symbol, 2 Dec 2026). Daniel, 2 Dec 2026: "when a test is open or on
   display, they can click a little symbol that gives this sheet as an explanation of what it is and misuses and when to use"
   and "keep it recognisable and don't make it a clutter issue". A small (i) (shared/icons "info") opens the test's sheet in a
   dialog: for, when to use, not for, the real example with its citation and licence, the result, the figure and how to report.
   The sheets are made by tools/one-pagers/make.mjs (source/web/one-pagers/<id>.json and <id>.svg); build.mjs puts the parts
   shown here into window.TALLY_ONE_PAGERS. Text reaches the page only as text (UI.el text), every word through tr; the figure
   is an <img> of the stored SVG, so nothing in it can run. Escape closes; focus goes back to what opened it.
   Global: TallyOnePager { has(id), open(id, from), button(id) }. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const T = () => root.TALLY_T || { tr: s => s };
  const tr = (s, v) => T().tr(s, v);
  const sheets = () => root.TALLY_ONE_PAGERS || {};
  const has = id => Object.prototype.hasOwnProperty.call(sheets(), id);
  const icon = n => root.UI.el('span', { class: 'i', svg: root.TallyIcons.svg(n) });

  /* the result table: a row with a different number of cells from the header above it starts a new table, with that row as its header */
  function tables(el, res) {
    const out = [];
    let head = res.head, body = [];
    const flush = () => { out.push(el('table', { class: 'oprt' }, el('thead', {}, el('tr', {}, head.map(c => el('th', { text: tr(String(c)) })))),
      el('tbody', {}, body.map(r => el('tr', {}, r.map(c => el('td', { text: tr(String(c)) }))))))); };
    for (const r of res.rows || []) {
      if (r.length !== head.length) { flush(); head = r; body = []; } else body.push(r);
    }
    flush();
    return out;
  }

  /* note: an optional sentence (already in words) on what this result's P value means; shown under "What does this P value mean?" */
  function open(id, from, note) {
    const d = root.document, S = sheets()[id];
    if (!S || !d) return null;
    const el = root.UI.el, back = from || d.activeElement;
    const old = d.querySelector('dialog.oneP'); if (old) old.remove();
    const ex = S.example || {}, src = String(ex.source || ''), lic = String(ex.licence || '');
    const sec = (h, ...kids) => el('section', {}, el('h3', { text: tr(h) }), ...kids);
    const p = (t, cls) => el('p', { class: cls || null, text: tr(String(t)) });
    const close = () => { if (dlg.open) dlg.close(); };
    const dlg = el('dialog', { class: 'oneP', 'aria-labelledby': 'oneP-h', 'data-sheet': id },
      el('div', { class: 'ophd' }, el('h2', { id: 'oneP-h', text: tr(S.test) }),
        el('button', { type: 'button', class: 'opx', 'aria-label': tr('Close'), onclick: close }, icon('close'))),
      el('div', { class: 'opcols' },
        el('div', { class: 'opl' },
          sec('For', p(S.for)),
          sec('When to use', el('ul', {}, (S.needs || []).map(n => el('li', {}, el('b', { text: tr(String(n.title)) }), ' ', tr(String(n.plain)))))),
          sec('Not for', p(S.notFor)),
          sec('Example', el('p', {}, el('b', { text: tr(String(ex.title || '')) })), p(ex.question),
            /* the citation; the licence is added only where the citation does not already say it (each fact once) */
            p(lic && !src.includes(lic) ? src + ' ' + tr('Licence: {l}.', { l: lic }) : src, 'opsrc'))),
        el('div', { class: 'opr' },
          el('figure', { class: 'opfig' },
            el('img', { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(String(S.svg || '')), alt: tr('Example figure: {t}', { t: tr(S.test) }) }),
            el('figcaption', { text: tr(String(S.legend || '')) })),
          sec('Result', S.result && S.result.words ? p(S.result.words) : null, ...tables(el, S.result || { head: [], rows: [] })),
          note ? sec('What does this P value mean?', el('p', { class: 'opnote', 'data-pnote': '1', text: String(note) })) : null,
          sec('How to report', el('p', {}, el('b', { text: tr('Methods') }), ' ', tr(String(S.methods || ''))),
            el('p', {}, el('b', { text: tr('Results') }), ' ', tr(String(S.results || '')))))));
    /* a click on the backdrop (outside the box) closes it too */
    dlg.addEventListener('click', e => { if (e.target === dlg) { const r = dlg.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(); } });
    dlg.addEventListener('close', () => { dlg.remove(); if (back && back.isConnected && back.focus) back.focus(); });
    d.body.appendChild(dlg);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    const x = dlg.querySelector('.opx'); if (x) x.focus();
    return dlg;
  }

  /* the small symbol: a button of its own (never inside another button), labelled with the test's name for screen readers */
  function button(id, name, note) {
    if (!has(id) || !root.UI) return null;
    const t = tr(name || sheets()[id].test);
    return root.UI.el('button', { type: 'button', class: 'opi', 'data-sheet': id, 'aria-haspopup': 'dialog', 'aria-label': tr('About {t}', { t }), title: tr('About {t}', { t }),
      onclick: e => { e.stopPropagation(); open(id, e.currentTarget, note); } }, icon('info'));
  }

  root.TallyOnePager = { has, open, button };
})(typeof globalThis !== 'undefined' ? globalThis : this);
