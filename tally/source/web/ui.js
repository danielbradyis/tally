/* Tally interface helpers (Oscail Office): elements, controls, hover text and dragging points.
   Text always goes in as text (textContent); the only markup inserted is SVG built by charts.js, which
   escapes every label. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';

  /* Chart markup as nodes. charts.js escapes every label; as a second guard, the markup is parsed inert (in a
     template, where nothing runs or loads) and anything that could run script is removed before it is shown:
     script-like elements, on... attributes, links that do not point inside the figure, and pictures that are not
     embedded PNG or SVG (the suite logos). */
  const BAD_TAGS = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'use', 'animate', 'set', 'animatetransform', 'animatemotion', 'image', 'a', 'style', 'link', 'meta', 'base', 'form', 'input', 'button', 'textarea', 'video', 'audio', 'source']);
  /* Nothing may name a picture or paint outside the figure (job win-fix, 5): no srcset and the like, no url( but to
     a #fragment, no image-set, and no backslash (a CSS escape could spell either) but in src. An embedded picture (src,
     checked above) keeps its own markup: an SVG shown as a picture loads nothing. */
  const OTHER_SRC = new Set(['srcset', 'imagesrcset', 'background', 'poster', 'lowsrc', 'dynsrc']);
  const REMOTE = /url\s*\(\s*(?!['"]?\s*#)|image-set\s*\(/i;
  function safeSvg(markup) {
    const t = document.createElement('template');
    t.innerHTML = String(markup);
    for (const e of [...t.content.querySelectorAll('*')]) {
      if (BAD_TAGS.has(e.localName.toLowerCase())) { e.remove(); continue; }
      for (const a of [...e.attributes]) {
        const name = a.name.toLowerCase();
        const v = a.value.trim();
        if (name.startsWith('on') || ((name === 'href' || name.endsWith(':href')) && !v.startsWith('#')) || (name === 'src' && !/^data:image\/(png|svg\+xml);/i.test(v)) || /^(javascript|vbscript):/i.test(v) || OTHER_SRC.has(name) || (name !== 'src' && REMOTE.test(v)) || (name !== 'src' && v.includes('\\'))) e.removeAttribute(a.name);
      }
    }
    return t.content;
  }

  /* el('div', { class: 'x', onclick: f, text: 'Hi' }, child, ...) */
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k === 'svg') n.replaceChildren(safeSvg(v));   /* chart markup from charts.js only, cleaned again */
      else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
      else if (v === true) n.setAttribute(k, '');
      else n.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) n.append(k instanceof Node ? k : String(k));
    return n;
  }
  /* "**bold** words" as text nodes and <b> elements: the only markup lessons.json may use. */
  function md(text, tag = 'span') {
    const n = el(tag);
    String(text).split(/(\*\*[^*]+\*\*)/).forEach(p => {
      if (/^\*\*[^*]+\*\*$/.test(p)) n.append(el('b', { text: p.slice(2, -2) })); else if (p) n.append(p);
    });
    return n;
  }

  let uid = 0;
  const id = () => 'u' + (++uid);

  function slider({ label, min, max, step = 1, value, fmt = v => v, onInput, hint }) {
    const i = id(), out = el('output', { for: i, text: fmt(value) });
    const input = el('input', { type: 'range', id: i, min, max, step, value, 'aria-describedby': hint ? i + 'h' : null });
    input.addEventListener('input', () => { out.textContent = fmt(+input.value); onInput(+input.value); });
    const wrap = el('div', { class: 'ctl slider' }, el('label', { for: i }, label, ' ', out), input, hint ? el('small', { id: i + 'h', text: hint }) : null);
    wrap.set = v => { input.value = v; out.textContent = fmt(+input.value); };
    wrap.input = input;
    return wrap;
  }
  function select({ label, options, value, onChange, ariaLabel }) {
    const i = id(), s = el('select', { id: i, 'aria-label': !label && ariaLabel ? ariaLabel : null });
    for (const [v, t] of options) s.append(el('option', { value: v, text: t, selected: String(v) === String(value) }));
    s.addEventListener('change', () => onChange(s.value));
    const wrap = el('div', { class: 'ctl' }, label ? el('label', { for: i, text: label }) : null, s);
    wrap.input = s;
    return wrap;
  }
  /* A typed value, read when the user leaves the box or presses Enter (not on every key, so the page can redraw). */
  function field({ label, value = '', placeholder = '', onChange }) {
    const i = id(), f = el('input', { type: 'text', id: i, value, placeholder, inputmode: 'decimal', autocomplete: 'off' });
    f.addEventListener('change', () => onChange(f.value));
    const wrap = el('div', { class: 'ctl' }, label ? el('label', { for: i, text: label }) : null, f);
    wrap.input = f;
    return wrap;
  }
  function check({ label, checked, onChange }) {
    const i = id(), c = el('input', { type: 'checkbox', id: i, checked });
    c.addEventListener('change', () => onChange(c.checked));
    const wrap = el('div', { class: 'ctl check' }, c, el('label', { for: i, text: label }));
    wrap.input = c;
    return wrap;
  }
  /* Segmented choice: [[value, label], ...] as a row of pressed / unpressed buttons. */
  function segmented({ label, options, value, onChange }) {
    const row = el('div', { class: 'seg', role: 'group', 'aria-label': label || '' });
    const set = v => { for (const b of row.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); };
    for (const [v, t] of options) row.append(el('button', { type: 'button', 'data-v': v, text: t, onclick: () => { set(v); onChange(v); } }));
    set(value);
    const wrap = el('div', { class: 'ctl' }, label ? el('span', { class: 'lbl', text: label }) : null, row);
    wrap.set = set;
    return wrap;
  }
  const button = (label, onclick, cls = '') => el('button', { type: 'button', class: cls, onclick, text: label });

  /* Small two-column table of figures: [[label, value], ...] */
  function kv(rows, cls = 'kv') {
    return el('table', { class: cls }, el('tbody', {}, rows.filter(Boolean).map(([k, v, title]) => el('tr', { title }, el('th', { scope: 'row', text: k }), el('td', { text: v })))));
  }
  /* A chart box: { svg } from charts.js inside a figure with a caption. */
  function chartBox(chart, caption, cls = '') {
    const f = el('figure', { class: 'chart ' + cls });
    const holder = el('div', { class: 'svg', svg: chart.svg });
    holder._chart = chart;
    f.append(holder);
    if (caption) f.append(el('figcaption', { text: caption }));
    return f;
  }

  /* ---------- hover text: one floating tip for every [data-tip] mark ---------- */
  let tip = null;
  function tooltips() {
    if (tip) return;
    tip = el('div', { id: 'tip', role: 'tooltip', hidden: true });
    document.body.append(tip);
    const place = e => {
      const r = tip.getBoundingClientRect(), pad = 14;
      let x = e.clientX + pad, y = e.clientY + pad;
      if (x + r.width > innerWidth - 6) x = e.clientX - r.width - pad;
      if (y + r.height > innerHeight - 6) y = e.clientY - r.height - pad;
      tip.style.left = Math.max(4, x) + 'px'; tip.style.top = Math.max(4, y) + 'px';
    };
    document.addEventListener('pointerover', e => {
      const t = e.target.closest && e.target.closest('[data-tip]');
      if (!t) return;
      tip.textContent = t.getAttribute('data-tip'); tip.hidden = false; place(e);
    });
    document.addEventListener('pointermove', e => { if (!tip.hidden) place(e); });
    document.addEventListener('pointerout', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) tip.hidden = true; });
    document.addEventListener('pointerdown', () => { tip.hidden = true; });
  }

  /* ---------- dragging points up and down ---------- */
  /* holder: element whose SVG (redrawn freely) has marks with data-drag="group:index"; holder._chart.y is the
     scale. onMove(g, i, value) during the drag, onEnd() after it. The scale of the drag's first frame is
     kept until it ends, so the axis does not slide under the pointer. */
  function draggable(holder, onMove, onEnd) {
    let drag = null;
    holder.addEventListener('pointerdown', e => {
      const t = e.target.closest('[data-drag]');
      if (!t || !holder._chart || !holder._chart.y) return;
      const [g, i] = t.getAttribute('data-drag').split(':').map(Number);
      drag = { g, i, y: holder._chart.y };
      e.preventDefault();
      holder.classList.add('dragging');
    });
    addEventListener('pointermove', e => {
      if (!drag) return;
      const svg = holder.querySelector('svg'); if (!svg) return;
      const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      const [lo, hi] = drag.y.domain, v = Math.max(lo, Math.min(hi, drag.y.inv(p.y)));
      onMove(drag.g, drag.i, v, drag.y.domain);
    });
    const stop = () => { if (!drag) return; drag = null; holder.classList.remove('dragging'); if (onEnd) onEnd(); };
    addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
    return { active: () => !!drag, domain: () => (drag ? drag.y.domain : null) };
  }

  /* Run a long simulation in slices so the window stays responsive. step(k) does run k; done() at the end. */
  function chunked(total, step, progress, done, slice = 12) {
    let k = 0, cancelled = false;
    const tick = () => {
      if (cancelled) return;
      const t0 = performance.now();
      while (k < total && performance.now() - t0 < slice) step(k++);
      if (progress) progress(k, total);
      if (k < total) setTimeout(tick, 0); else if (done) done();
    };
    setTimeout(tick, 0);
    return () => { cancelled = true; };
  }

  root.UI = { el, md, safeSvg, slider, select, field, check, segmented, button, kv, chartBox, tooltips, draggable, chunked };
})(typeof globalThis !== 'undefined' ? globalThis : this);
