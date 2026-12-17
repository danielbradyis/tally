/* Tally figure page, the two page views (round 20 designs G-5 and G-6; Daniel, 21 Nov: "View on an A4 page and view
   in a publication must be there"). NS.sheets: size(api) -> { w, h } in mm of the sheet shown; figureFor(api) -> the
   figure as that page draws it (its width, and for a journal its text size; the record itself is not changed);
   node(api, r, figureNode) -> the sheet. NS.pageViews: the Page tab of each view. The figure is never scaled to fit:
   it is drawn again at the width the page gives it (TF-P-1). MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (text, vars) => root.TALLY_T.tr(text, vars), N_ = root.TALLY_T.N_ || (text => text);   // tr looked up on each use (a new language applies at once); N_ marks words made at load
  const NS = root.TallyFigurePage = root.TallyFigurePage || {};
  const PAPERS = { a4p: { w: 210, h: 297, words: N_('A4, portrait') }, a4l: { w: 297, h: 210, words: N_('A4, landscape') }, letter: { w: 215.9, h: 279.4, words: N_('US Letter, portrait') } };
  const JOURNAL = { page: 183, col: 89, gutter: 5, margin: 13.5, h: 270 };   // mm: portrait A4 two-column journal page (210 x 297 mm)
  const CAPTION_PT = 8, FOOT_PT = 7, PT = 25.4 / 72;
  const clone = v => JSON.parse(JSON.stringify(v));
  const print = f => {
    const p = Object.assign({ paper: 'a4p', margins: 20, width: 'full', caption: 'below' }, f.print);
    const m = Number.isFinite(p.margins) ? p.margins : 20;
    return Object.assign(p, {
      mTop: Number.isFinite(p.mTop) ? p.mTop : m,
      mBottom: Number.isFinite(p.mBottom) ? p.mBottom : m,
      mLeft: Number.isFinite(p.mLeft) ? p.mLeft : m,
      mRight: Number.isFinite(p.mRight) ? p.mRight : m,
    });
  };
  const pub = f => Object.assign({ journal: 'two', width: 'one', text: 11 }, f.pub);

  function printWidth(f) {
    const P = print(f), paper = PAPERS[P.paper] || PAPERS.a4p, inner = paper.w - P.mLeft - P.mRight;
    if (P.width === 'full') return Math.floor(inner);
    return Math.min(+P.width || Math.floor(inner), Math.floor(inner));
  }
  function pubWidth(f) { const J = pub(f); return J.journal === 'one' || J.width === 'two' ? JOURNAL.page : J.width === 'onehalf' ? 120 : JOURNAL.col; }
  /* Panels that do not fit the width side by side go under each other (nothing is shrunk). */
  function reflow(api, f, width) {
    const r0 = api.M().draw(f, api.study, api.F()), L = f.layout;
    const each = r0.ok ? Math.max(...r0.items.filter(x => x.ok).map(x => x.w)) : Math.floor(L.width / Math.max(1, L.cols)) - L.gap;   // the widest panel as drawn
    const cols = Math.max(1, Math.min(L.cols, Math.floor((width + L.gap) / (each + L.gap))));
    if (cols < L.cols) { const n = Math.min(f.panels.length, L.rows * L.cols); L.cols = cols; L.rows = Math.ceil(n / cols); }
    L.width = width;
    return f;
  }
  const sheets = {
    size(api) {
      const f = api.fig();
      if (api.ui.view === 'a4') { const p = PAPERS[print(f).paper] || PAPERS.a4p; return { w: p.w, h: p.h }; }
      const r = api.last(), wide = pubWidth(f) > JOURNAL.col;   // a journal page grows with the figure: lines above it, the caption under it
      return { w: JOURNAL.page + 2 * JOURNAL.margin, h: Math.max(JOURNAL.h, r && r.ok ? r.h + (wide ? 22 : 30) + 16 : 0) + 2 * JOURNAL.margin };
    },
    figureFor(api) {
      const f = clone(api.fig());
      if (api.ui.view === 'a4') return reflow(api, f, printWidth(f));
      f.style = api.M().withText(f.style, pub(f).text);
      return reflow(api, f, pubWidth(f));
    },
    node(api, r, figureNode) {
      const { h, ui, len } = api, z = ui.zoom, f = api.fig(), sz = sheets.size(api);
      const sheet = h('div', { class: 'sheetp' });
      sheet.style.width = len(sz.w, z); sheet.style.height = len(sz.h, z);
      const capText = () => {
        if (!r.ok) return null;
        const p = h('p', { class: 'pcap' });
        p.style.fontSize = len(CAPTION_PT * PT, z); p.style.width = len(r.w, z); p.style.marginTop = len(2, z);
        for (const c of r.caption) p.appendChild(c.bold && c.italic ? h('b', null, h('i', null, c.text)) : c.bold ? h('b', null, c.text) : c.italic ? h('i', null, c.text) : document.createTextNode(c.text));   /* bold and italic: a species name in the legend's first sentence */
        return p;
      };
      if (ui.view === 'a4') {
        const P = print(f);
        sheet.style.padding = `${len(P.mTop, z)} ${len(P.mRight, z)} ${len(P.mBottom, z)} ${len(P.mLeft, z)}`;
        sheet.appendChild(figureNode(r));
        if (P.caption === 'below') { const c = capText(); if (c) sheet.appendChild(c); }
        const foot = h('div', { class: 'pfoot' }, h('span', null, api.study.title), h('span', null, tr('Page {n} of {all}', { n: 1, all: 1 })));
        foot.style.fontSize = len(FOOT_PT * PT, z); foot.style.left = len(P.mLeft, z); foot.style.right = len(P.mRight, z); foot.style.bottom = len(Math.max(4, P.mBottom * 0.55), z);
        sheet.appendChild(foot);
      } else {
        // a portrait journal page: realistic subtle text lines matching body font scale, figure in one or both columns
        const lines = n => { const b = h('div', { class: 'jl' }); for (let i = 0; i < n; i++) { const x = h('i'); x.style.height = len(0.95, z); x.style.margin = len(1.5, z) + ' 0'; if (i % 7 === 6) x.style.width = '64%'; b.appendChild(x); } return b; };
        sheet.style.padding = len(JOURNAL.margin, z);
        const fig = h('div', { class: 'pfig' }, figureNode(r), capText());
        const grid = h('div', { class: 'jr' + (pubWidth(f) > JOURNAL.col ? ' wide' : '') });
        grid.style.columnGap = len(JOURNAL.gutter, z);
        if (pubWidth(f) > JOURNAL.col) { grid.appendChild(fig); grid.appendChild(lines(22)); grid.appendChild(lines(22)); }
        else { grid.appendChild(h('div', null, fig, lines(18))); grid.appendChild(lines(36)); }
        sheet.appendChild(grid);
      }
      return h('div', { class: 'sheetbg' }, sheet);
    },
  };

  const pageViews = {
    a4(api, C) {
      const f = api.fig(), P = print(f), set = (k, v) => api.change(() => {
        const g = api.fig();
        g.print = Object.assign({}, print(g), { [k]: v });
        /* Sync chosen figure width across A4, Publication, and Screen views (Daniel, 13 Dec 2026) */
        if (k === 'width') {
          const mmW = v === 'full' ? Math.floor((PAPERS[g.print.paper] || PAPERS.a4p).w - g.print.mLeft - g.print.mRight) : +v;
          if (Number.isFinite(mmW) && mmW > 0) g.layout.width = mmW;
          g.pub = Object.assign({}, pub(g), { width: v === '89' ? 'one' : v === '120' ? 'onehalf' : 'two' });
        }
      });
      const inner = Math.floor((PAPERS[P.paper] || PAPERS.a4p).w - P.mLeft - P.mRight);
      const mBox = (k, lbl) => api.h('label', { class: 'mcell', title: tr('{side} margin (mm)', { side: tr(lbl) }) },
        api.h('span', { class: 'mlbl' }, tr(lbl)),
        C.num(api, P[k], '', { min: 5, max: 50, step: 1 }, v => set(k, v), lbl + ' margin'));
      return [
        C.head(api, N_('Page')),
        C.row(api, N_('Paper'), C.select(api, Object.entries(PAPERS).map(([k, p]) => [k, p.words]), P.paper, v => set('paper', v), N_('Paper'))),
        C.row(api, N_('Margins (mm)'), api.h('div', { class: 'mgrid' }, mBox('mTop', N_('Top')), mBox('mBottom', N_('Bottom')), mBox('mLeft', N_('Left')), mBox('mRight', N_('Right'))), 'wrap'),
        C.row(api, N_('Figure width'), C.select(api, [['full', tr('Full width, {mm} mm', { mm: inner })], ['183', N_('Two columns, 183 mm')], ['120', N_('One and a half columns, 120 mm')], ['89', N_('One column, 89 mm')]].filter(([k]) => k === 'full' || +k <= inner), P.width, v => set('width', v), N_('Figure width'))),
        C.row(api, N_('Caption'), C.select(api, [['below', N_('Below the figure')], ['none', N_('Not on the page')]], P.caption, v => set('caption', v), N_('Caption'))),
      ];
    },
    publication(api, C) {
      const f = api.fig(), J = pub(f), set = (k, v) => api.change(() => {
        const g = api.fig();
        g.pub = Object.assign({}, pub(g), { [k]: v });
        if (k === 'width' || k === 'journal') {
          const wMm = pubWidth(g);
          g.layout.width = wMm;
          g.print = Object.assign({}, print(g), { width: wMm <= 95 ? '89' : wMm <= 130 ? '120' : '183' });
        }
      });
      return [
        C.head(api, N_('Page')),
        C.row(api, N_('Journal'), C.select(api, [['two', N_('Two columns, 89 mm')], ['one', N_('One column, 183 mm')]], J.journal, v => set('journal', v), N_('Journal'))),
        J.journal === 'two' ? C.row(api, N_('Figure width'), C.select(api, [['one', N_('One column, 89 mm')], ['onehalf', N_('Half page, 120 mm')], ['two', N_('Two columns, 183 mm')]], J.width, v => set('width', v), N_('Figure width'))) : null,
        C.row(api, N_('Text size'), C.num(api, J.text, 'pt', { min: 6, max: 12, step: 0.5 }, v => set('text', v), N_('Text size'))),
      ];
    },
  };
  NS.sheets = sheets;
  NS.pageViews = pageViews;
})(typeof window !== 'undefined' ? window : globalThis);
