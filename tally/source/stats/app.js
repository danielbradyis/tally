/* The page: start (00), empty sheet (01), the sheet. Loads the built-in silkworm example (#silkworm) or a file the user chose. */
(function (g) {
  'use strict';
  const TS = g.TS, tr = TS.tr, d = document;
  const $ = id => d.getElementById(id);
  function el(tag, cls, text) { const e = d.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  let screen = 'start', title = '', route = '', errKey = '';
  const main = $('main'), bar = $('bar'), pick = $('pick');
  let sheet = null;

  function renderBar() {
    bar.replaceChildren();
    const brand = el('div', 'brand'); brand.appendChild(el('b', '', tr('stats.brand')));
    if (screen !== 'start') brand.appendChild(el('span', '', title || tr('stats.untitled')));
    bar.appendChild(brand);
    if (screen !== 'start') {
      const nav = el('nav', 'tabs');
      [['sheet', true], ['spaces', false], ['results', false], ['figures', false]].forEach(([k, on]) => {
        const a = el('a', on ? 'on' : '', tr('stats.tab.' + k)); if (on) a.setAttribute('aria-current', 'page'); else a.setAttribute('aria-disabled', 'true'); nav.appendChild(a);
      });
      bar.appendChild(nav);
    }
    const right = el('div', 'right');
    if (screen === 'sheet' && route) right.appendChild(el('a', '', route));
    else if (screen !== 'start') { const a = el('a', '', tr('stats.open')); a.setAttribute('role', 'button'); a.tabIndex = 0; a.addEventListener('click', () => pick.click()); a.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick.click(); } }); right.appendChild(a); }
    else { const a = el('a', '', tr('stats.about')); a.setAttribute('role', 'button'); a.tabIndex = 0; a.addEventListener('click', showAbout); a.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showAbout(); } }); right.appendChild(a); }
    bar.appendChild(right);
  }

  /* About, from the start screen: Tally's MIT licence, the Lexend font's OFL notice and a note where the notices file of every other part is (licence-fix, 29 Nov 2026) */
  function showAbout() {
    const dlg = el('dialog', 'about float'); dlg.setAttribute('aria-label', tr('stats.about'));
    dlg.appendChild(el('h3', '', tr('stats.about'))); dlg.appendChild(el('p', '', tr('stats.about.p')));
    dlg.appendChild(el('pre', 'licence', tr('stats.about.mit'))); dlg.appendChild(el('p', '', tr('stats.about.lexend'))); dlg.appendChild(el('p', '', tr('stats.about.others')));
    const close = el('button', '', tr('stats.about.close')); close.type = 'button'; close.addEventListener('click', () => dlg.close()); dlg.appendChild(close);
    dlg.addEventListener('close', () => dlg.remove());
    d.body.appendChild(dlg); dlg.showModal();
  }

  function err() { if (!errKey) return null; const p = el('p', 'err', tr(errKey)); p.setAttribute('role', 'alert'); return p; }

  function showStart() {
    closeTitleCard(); screen = 'start'; title = ''; route = ''; renderBar(); main.replaceChildren(); main.className = 'page p-start';
    const c = el('div', 'c'); c.appendChild(el('p', 'cap', tr('stats.start.cap'))); c.appendChild(el('h1', '', tr('stats.start.title')));
    const e = err(); if (e) c.appendChild(e);
    const av = el('div', 'av');
    const cards = [['plan', false], ['analyse', true], ['use', true]];
    cards.forEach(([k, live], i) => {
      const card = el('div', 'float'); const pc = el('div', 'pc'); pc.innerHTML = TS.art[i]; /* fixed drawings from the build, never file text */
      const sw = pc.querySelector('.sw'); if (sw) sw.textContent = tr('stats.start.use.sw');
      card.appendChild(pc); card.appendChild(el('h2', '', tr('stats.start.' + k + '.h'))); card.appendChild(el('p', '', tr('stats.start.' + k + '.p'))); card.appendChild(el('p', 'st', tr('stats.start.' + k + '.s')));
      /* "Use Tally stats" asks the field of research first, once, when none is set (field.js; Daniel, 27 Nov 2026); Choose and Skip both go on to the sheet */
      const go = k === 'use' ? () => { const F = g.TallyField; if (F && F.need()) F.ask(() => showEmpty()); else showEmpty(); } : showEmpty;
      if (live) { card.classList.add('live'); card.tabIndex = 0; card.setAttribute('role', 'button'); card.addEventListener('click', go); card.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } }); }
      av.appendChild(card);
    });
    c.appendChild(av); main.appendChild(c);
  }

  function showEmpty() {
    closeTitleCard(); screen = 'empty'; title = ''; route = ''; if (sheet) sheet.closeMenu(); renderBar(); main.replaceChildren(); main.className = 'page p-empty';
    main.appendChild(el('h1', '', tr('stats.empty.title')));
    const paste = el('a', 'paste'); paste.setAttribute('role', 'button'); paste.tabIndex = 0; paste.appendChild(el('i', '', '+')); paste.appendChild(d.createTextNode(tr('stats.empty.paste')));
    const doPaste = () => { try { navigator.clipboard.readText().then(t => loadText(t, '', null), () => {}); } catch (e) { /* no clipboard access: the paste key still works */ } };
    paste.addEventListener('click', doPaste); paste.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); doPaste(); } });
    main.appendChild(paste);
    const e = err(); if (e) main.appendChild(e);
    const grow = el('div', 'grow'); const t = el('table', 'egrid'); const th = el('thead'); const trh = el('tr');
    for (let i = 0; i < 6; i++) { const h = el('th', '', tr('stats.col.title')); if (i === 0) { h.tabIndex = 0; h.id = 'first-title'; h.addEventListener('focus', openTitleCard); h.addEventListener('click', openTitleCard); } trh.appendChild(h); } th.appendChild(trh); t.appendChild(th);
    const tb = el('tbody'); const gap = el('tr', 'gap'); const gc = el('td'); gc.colSpan = 6; gap.appendChild(gc); tb.appendChild(gap);
    for (let r = 0; r < 13; r++) { const row = el('tr'); for (let c = 0; c < 6; c++) row.appendChild(el('td')); tb.appendChild(row); }
    t.appendChild(tb); grow.appendChild(t);
    setTimeout(() => { const f = $('first-title'); if (f && screen === 'empty') f.focus({ preventScroll: true }); }, 0); grow.appendChild(el('b', 'add c', '+')); grow.appendChild(el('b', 'add r', '+')); main.appendChild(grow);
  }

  /* the column title card of picture 01: the same card as 01b, with its example words as placeholders, at the card position */
  let titleCard = null;
  function closeTitleCard() { if (titleCard) { titleCard.remove(); titleCard = null; } }
  function openTitleCard() {
    if (titleCard) return;
    const c = el('div', 'float card'); c.setAttribute('role', 'dialog'); c.appendChild(el('h3', '', tr('stats.card.h')));
    const cap = el('div', 'cap', tr('stats.card.fields')); cap.appendChild(el('b', 'inl', tr('stats.card.use'))); c.appendChild(cap);
    [['name', true], ['measure', false], ['unit', true]].forEach(([k, on]) => {
      const fr = el('div', 'frow'); fr.appendChild(el('span', '', tr(k === 'measure' ? 'stats.card.measure' : 'stats.card.' + k)));
      const inp = el('input', 'field'); inp.type = 'text'; inp.maxLength = 200; inp.placeholder = tr('stats.card.ph.' + k); fr.appendChild(inp);
      const tg = el('i', 'tg' + (on ? ' on' : '')); fr.appendChild(tg); c.appendChild(fr);
    });
    c.appendChild(el('div', 'cap', tr('stats.card.label'))); c.appendChild(el('div', 'prev', tr('stats.card.ph.name') + ' (' + tr('stats.card.ph.unit') + ')'));
    d.body.appendChild(c); titleCard = c;
  }
  d.addEventListener('mousedown', e => { if (titleCard && !titleCard.contains(e.target) && e.target.id !== 'first-title') closeTitleCard(); });
  d.addEventListener('keydown', e => { if (e.key === 'Escape') closeTitleCard(); });

  function showSheet(table, name, rt, meta) {
    closeTitleCard(); screen = 'sheet'; title = name; route = rt || ''; errKey = ''; renderBar(); main.replaceChildren(); main.className = 'page p-sheet';
    const host = el('div', 'sheethost'); main.appendChild(host);
    if (!sheet || sheet.host !== host) { if (sheet) sheet.destroy(); sheet = TS.Sheet(host, { visible: () => screen === 'sheet' }); sheet.host = host; }
    sheet.load(table, meta);
  }

  function fail(key) { errKey = key; if (screen === 'sheet') { const p = err(); const old = main.querySelector('.err'); if (old) old.remove(); main.insertBefore(p, main.firstChild); } else if (screen === 'empty') showEmpty(); else showStart(); }

  function loadText(text, name, example, pasted) {
    const r = pasted ? TS.csv.parsePasted(text) : TS.csv.parse(text);
    if (!r.ok) { fail(r.error); return; }
    errKey = ''; showSheet(r, name || tr('stats.untitled'), example ? example.route : '', example ? example.meta : null);
  }

  function loadExample(id) {
    const ex = TS.examples[id], text = g.TS_EXAMPLES && g.TS_EXAMPLES[id];
    if (!ex || typeof text !== 'string') return false;
    loadText(text, ex.name, ex); return true;
  }

  pick.addEventListener('change', () => {
    const f = pick.files && pick.files[0]; pick.value = '';
    if (!f) return;
    if (f.size > TS.csv.limits.MAX_CHARS) { fail('stats.err.large'); return; }
    const base = f.name.replace(/\.[^.]*$/, '');
    f.text().then(t => loadText(t, base, null), () => fail('stats.err.read'));
  });
  d.addEventListener('paste', e => {
    if (screen === 'start' || (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName))) return;
    const t = e.clipboardData && e.clipboardData.getData('text'); if (t) { e.preventDefault(); loadText(t, '', null, true); }
  });

  /* #silkworm or ?example=silkworm opens the example at once */
  const m = /(?:^#|[?&]example=)([\w-]+)/.exec((g.location.hash || '') + (g.location.search || ''));
  if (!(m && loadExample(m[1]))) showStart();
  TS.app = { showStart, showEmpty, loadText, loadExample, get screen() { return screen; } };
})(window);
