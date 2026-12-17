/* Tally's one Download control (Daniel, 2026-11-19: "a single download button with the drop-down bubble menu and
   the different file types ... Just click and download."). One button opens a small menu of file types; one click on
   a type runs it and closes the menu. Used by Tally stats (tally/prototype) and meant for the figure editor too.
   The menu does not save anything itself: each item carries the page's own attributes (data-do="...", an id) or an
   onclick, so the page's existing handler makes the file (through the Artifact downloads capability where offered).
     TallyDownload.menu({ label, items: [{ text, attrs }], cls })  -> markup; text and attrs are escaped here
     TallyDownload.element({ label, items: [{ text, attrs, run }], cls }) -> element (for pages built with the DOM)
   Styles: download-menu.css. Keys: Enter, Space or Down opens and moves to the first type; Up and Down move; Escape
   closes and returns to the button; a click elsewhere closes. Look: the figures team's still, tally/docs/design/figure-editor-trial/menu-design-2026-11-19/07-download-menu.png.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const CHEV = '<span class="dlm-i" aria-hidden="true"></span>';   // a small solid caret, drawn in CSS
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const NAME = /^(id|data-[a-z0-9-]+|aria-label|title)$/;   // the only attributes an item may carry
  const attrs = a => Object.keys(a || {}).filter(k => NAME.test(k)).map(k => ` ${k}="${esc(a[k])}"`).join('');
  let n = 0;
  function menu(o) {
    const id = 'dlm-' + (++n);
    return `<div class="dlm${o.cls ? ' ' + esc(o.cls) : ''}"><button type="button" class="btn dlm-btn" aria-haspopup="menu" aria-expanded="false" aria-controls="${id}">${esc(o.label)}${CHEV}</button>`
      + `<div class="dlm-menu" role="menu" id="${id}" hidden>${o.items.map(it => `<button type="button" role="menuitem" class="dlm-item"${attrs(it.attrs)}>${esc(it.text)}</button>`).join('')}</div></div>`;
  }
  function element(o) {
    const box = document.createElement('div'); box.innerHTML = menu(o); const el = box.firstChild;
    el.querySelectorAll('.dlm-item').forEach((b, i) => { if (o.items[i].run) b.addEventListener('click', o.items[i].run); });
    return el;
  }
  const menuOf = b => b && b.closest('.dlm');
  // the lowest point the menu can show at: the window, or the nearest panel that scrolls or clips; past it, it opens upward
  function roomBelow(d) { for (let e = d.parentElement; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).overflowY !== 'visible') return Math.min(innerHeight, e.getBoundingClientRect().bottom); return innerHeight; }
  function shut(d, focus) { if (!d) return; const m = d.querySelector('.dlm-menu'), b = d.querySelector('.dlm-btn'); if (m.hidden) return; m.hidden = true; b.setAttribute('aria-expanded', 'false'); if (focus) b.focus(); }
  function shutAll(except) { document.querySelectorAll('.dlm').forEach(d => { if (d !== except) shut(d, false); }); }
  function show(d, first) { shutAll(d); const m = d.querySelector('.dlm-menu'); m.hidden = false; d.classList.remove('dlm-up'); if (m.getBoundingClientRect().bottom > roomBelow(d)) d.classList.add('dlm-up'); d.querySelector('.dlm-btn').setAttribute('aria-expanded', 'true'); if (first) { const it = m.querySelector('.dlm-item'); if (it) it.focus(); } }
  // one set of listeners for the whole page, so menus drawn again and again need no wiring
  document.addEventListener('click', ev => {
    if (!ev.isTrusted) return;   // a page's own script clicking (a download link) is not the person clicking elsewhere
    const t = ev.target instanceof Element ? ev.target : null, d = menuOf(t);
    if (t && t.closest('.dlm-btn')) { const m = d.querySelector('.dlm-menu'); if (m.hidden) show(d, ev.detail === 0); else shut(d, false); return; }
    if (t && t.closest('.dlm-item')) { setTimeout(() => { const a = document.activeElement; shut(d, d.isConnected && (!a || a === document.body || d.contains(a))); }, 0); return; }   // after the page's own handler has run; focus back on the button unless the page moved it on purpose
    shutAll(null);
  });
  document.addEventListener('keydown', ev => {
    const t = ev.target instanceof Element ? ev.target : null, d = menuOf(t); if (!d) return;
    const items = Array.from(d.querySelectorAll('.dlm-item')), i = items.indexOf(t);
    if (ev.key === 'Escape') { if (!d.querySelector('.dlm-menu').hidden) { ev.preventDefault(); ev.stopPropagation(); shut(d, true); } return; }
    if (t.classList.contains('dlm-btn') && ev.key === 'ArrowDown') { ev.preventDefault(); show(d, true); return; }
    if (i < 0) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); items[(i + (ev.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
    else if (ev.key === 'Home' || ev.key === 'End') { ev.preventDefault(); items[ev.key === 'Home' ? 0 : items.length - 1].focus(); }
    else if (ev.key === 'Tab') shut(d, false);
  }, true);
  // focus leaving a menu (Shift+Tab from its button, or Tab out) closes it
  document.addEventListener('focusout', ev => { const d = menuOf(ev.target instanceof Element ? ev.target : null); if (d && ev.relatedTarget instanceof Node && !d.contains(ev.relatedTarget)) shut(d, false); });   // no relatedTarget: a click, which the click listener handles (WebKit does not focus a clicked button)
  window.TallyDownload = { menu, element };
})();
