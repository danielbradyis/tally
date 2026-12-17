/* Tally format bar (Part B; Daniel, 4 Dec 2026: "one small Word-style bar appears just above the selection, as in
   Word", design/raw/2026-12-04-daniel-units-predictive-designed-mini-format-bar-npg-figures-panel-designer-*; review
   header-figure-ux-review-2026-12-04.md "One text tool everywhere"). One module, one look, wherever text is selected:
     TallyFormatBar.edit(el, runs, { size, onDone(runs), onCancel() })   formatted text edited in place (figures)
     TallyFormatBar.input(inputEl)                                         a plain text box (title row, panel boxes):
                                                                           super/subscript as real characters, symbols
   Runs are { text, bold, italic, underline, sup, sub, colour, size }, the caption's own shape (figures/core.js rich).
   Text reaches the page only as text nodes; colours and sizes are set through the CSSOM (strict CSP).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (text, vars) => (root.TALLY_T ? root.TALLY_T.tr(text, vars) : text), N_ = (root.TALLY_T && root.TALLY_T.N_) || (t => t);
  const FB = root.TallyFormatBar = root.TallyFormatBar || {};
  const KEYS = ['bold', 'italic', 'underline', 'strike', 'sup', 'sub', 'colour', 'size'];
  const HEX = /^#[0-9a-f]{6}$/i;

  /* ---------- runs (no page needed; tested in node) ---------- */
  const fmtOf = r => { const o = {}; for (const k of KEYS) if (r[k] !== undefined && r[k] !== false && r[k] !== null) o[k] = r[k]; return o; };
  const same = (a, b) => KEYS.every(k => a[k] === b[k]);
  function tidy(runs) {
    const out = [];
    for (const r of runs || []) {
      if (!r || typeof r.text !== 'string' || !r.text) continue;
      const o = Object.assign({ text: r.text }, fmtOf(r)), last = out[out.length - 1];
      if (last && same(last, o)) last.text += o.text; else out.push(o);
    }
    return out;
  }
  const plain = runs => (runs || []).map(r => r.text).join('');
  /* runs cut at a and b: [before, inside, after] */
  function split(runs, a, b) {
    const L = [], M = [], R = []; let at = 0;
    for (const r of tidy(runs)) {
      const s = at, e = at + r.text.length; at = e;
      const cut = (x, y) => Object.assign({}, r, { text: r.text.slice(x - s, y - s) });
      if (e <= a) L.push(r); else if (s >= b) R.push(r);
      else { if (s < a) L.push(cut(s, a)); M.push(cut(Math.max(s, a), Math.min(e, b))); if (e > b) R.push(cut(b, e)); }
    }
    return [L, M, R];
  }
  /* does every character from a to b carry key (with this value, for colour and size)? */
  function has(runs, a, b, key, value) {
    const M = split(runs, a, b)[1];
    return M.length > 0 && M.every(r => (value === undefined ? !!r[key] : r[key] === value));
  }
  /* set key on a..b (value null or false takes it off); super and subscript exclude each other */
  function apply(runs, a, b, key, value) {
    if (!KEYS.includes(key) || !(b > a)) return tidy(runs);
    const [L, M, R] = split(runs, a, b);
    for (const r of M) {
      if (value === null || value === false || value === undefined) delete r[key];
      else { r[key] = value; if (key === 'sup') delete r.sub; if (key === 'sub') delete r.sup; }
    }
    return tidy(L.concat(M, R));
  }
  /* B, I, U, x2, x2: on for all if any lacks it, else off for all (as Word) */
  const toggle = (runs, a, b, key) => apply(runs, a, b, key, has(runs, a, b, key) ? null : true);
  /* text typed or pasted over a..b takes the format of the character before it (or after, at the start) */
  function insert(runs, a, b, text) {
    const [L, , R] = split(runs, a, b), near = L.length ? L[L.length - 1] : R[0] || {};
    return tidy(L.concat([Object.assign(fmtOf(near), { text: String(text) })], R));
  }
  /* real characters for a plain box (units survive into Excel, Prism and the figures): what has no such character stays */
  const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '−': '⁻', '+': '⁺', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ' };
  const SUB = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '-': '₋', '−': '₋', '+': '₊', '=': '₌', '(': '₍', ')': '₎' };
  const back = m => Object.fromEntries(Object.entries(m).filter(([k]) => k !== '−').map(([k, v]) => [v, k]));
  const UNSUP = back(SUP), UNSUB = back(SUB);
  /* x2 on characters already raised lowers them back (a toggle, as on formatted text) */
  const raise = t => ([...t].every(c => UNSUP[c] || !SUP[c]) && [...t].some(c => UNSUP[c]) ? [...t].map(c => UNSUP[c] || c).join('') : [...t].map(c => SUP[c] || UNSUB[c] && SUP[UNSUB[c]] || c).join(''));
  const lower = t => ([...t].every(c => UNSUB[c] || !SUB[c]) && [...t].some(c => UNSUB[c]) ? [...t].map(c => UNSUB[c] || c).join('') : [...t].map(c => SUB[c] || UNSUP[c] && SUB[UNSUP[c]] || c).join(''));
  /* Greek letters and the symbols of units and statistics words (figure spec TF-E-4) */
  const SYMBOLS = ['α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'κ', 'λ', 'μ', 'ν', 'ξ', 'π', 'ρ', 'σ', 'τ', 'φ', 'χ', 'ψ', 'ω',
    'Γ', 'Δ', 'Θ', 'Λ', 'Σ', 'Φ', 'Ψ', 'Ω', 'µ', '°', '±', '×', '÷', '≤', '≥', '≈', '≠', '→', '‰', '∞', '′', 'Å', '℃'];
  const COLOURS = [['#000000', N_('Black')], ['#0072b2', N_('Blue')], ['#d55e00', N_('Vermilion')], ['#009e73', N_('Green')], ['#cc79a7', N_('Pink')], ['#e69f00', N_('Orange')], ['#56b4e9', N_('Sky blue')], ['#f0e442', N_('Yellow')], ['#808080', N_('Grey')]];
  const SIZES = [5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 24];
  Object.assign(FB, { tidy, plain, split, has, apply, toggle, insert, raise, lower, SYMBOLS, COLOURS, SIZES });

  /* ---------- the page ---------- */
  const doc = () => root.document;
  function el(tag, attrs, ...kids) {
    const e = doc().createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
    for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.appendChild(typeof k === 'string' ? doc().createTextNode(k) : k);
    return e;
  }
  /* runs as nodes inside an editor: b, i, u, sup, sub elements; colour and size by the CSSOM, kept in data-c and data-s */
  function paint(box, runs, base) {
    box.textContent = '';
    for (const r of tidy(runs)) {
      let n = doc().createTextNode(r.text);
      for (const [k, tag] of [['bold', 'b'], ['italic', 'i'], ['underline', 'u'], ['strike', 's'], ['sup', 'sup'], ['sub', 'sub']]) if (r[k]) { const w = el(tag); w.appendChild(n); n = w; }
      if (r.colour || r.size) { const s = el('span'); if (r.colour) { s.dataset.c = r.colour; s.style.color = r.colour; } if (r.size) { s.dataset.s = String(r.size); s.style.fontSize = (r.size / (base || 10)) + 'em'; } s.appendChild(n); n = s; }
      box.appendChild(n);
    }
  }
  /* the runs an editor holds now (also after the browser typed into it) */
  function read(box) {
    const out = [], w = doc().createTreeWalker(box, 4);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const r = { text: t.nodeValue.replace(/[\u0000-\u001f\u007f]/g, '') };
      for (let p = t.parentNode; p && p !== box; p = p.parentNode) {
        const n = p.nodeName;
        if (n === 'B' || n === 'STRONG') r.bold = true; else if (n === 'I' || n === 'EM') r.italic = true; else if (n === 'U') r.underline = true; else if (n === 'S' || n === 'STRIKE' || n === 'DEL') r.strike = true;
        else if (n === 'SUP' && !r.sub) r.sup = true; else if (n === 'SUB' && !r.sup) r.sub = true;
        if (p.dataset && p.dataset.c && !r.colour && HEX.test(p.dataset.c)) r.colour = p.dataset.c;
        if (p.dataset && p.dataset.s && !r.size && Number.isFinite(+p.dataset.s)) r.size = +p.dataset.s;
      }
      out.push(r);
    }
    return tidy(out);
  }
  /* the selection inside box as character places [a, b], or null */
  function places(box) {
    const s = doc().getSelection && doc().getSelection();
    if (!s || !s.rangeCount) return null;
    const rg = s.getRangeAt(0);
    if (!box.contains(rg.startContainer) || !box.contains(rg.endContainer)) return null;
    const at = (node, off) => { const r = doc().createRange(); r.selectNodeContents(box); r.setEnd(node, off); return r.toString().length; };
    return [at(rg.startContainer, rg.startOffset), at(rg.endContainer, rg.endOffset)];
  }
  function choose(box, a, b) {
    const w = doc().createTreeWalker(box, 4), r = doc().createRange();
    let at = 0, A = null, B = null, last = null;
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const n = t.nodeValue.length; last = t;
      if (!A && a <= at + n) A = [t, a - at];
      if (!B && b <= at + n) { B = [t, b - at]; break; }
      at += n;
    }
    if (!last) { r.selectNodeContents(box); r.collapse(true); } else { r.setStart(...(A || [last, last.nodeValue.length])); r.setEnd(...(B || [last, last.nodeValue.length])); }
    const s = doc().getSelection(); s.removeAllRanges(); s.addRange(r);
  }

  /* the one bar (a single element for the page, moved to each selection) */
  let bar = null, target = null, pop = null, kept = null;
  const btn = (face, label, act, cls) => el('button', { type: 'button', class: 'fb-b' + (cls ? ' ' + cls : ''), 'aria-label': tr(label), title: tr(label), 'data-fb': act, onmousedown: e => e.preventDefault(), onclick: () => run(act) }, face);
  function make() {
    bar = el('div', { class: 'tfb', role: 'toolbar', 'aria-label': tr('Format'), hidden: true });
    bar.addEventListener('mousedown', e => { if (!e.target.closest('select, input')) e.preventDefault(); });
    /* the keyboard in the bar (review, 5 Dec): arrows move between its controls, Esc or Tab go back to the text (the edit stays open) */
    bar.addEventListener('keydown', e => {
      const items = controls(), i = items.indexOf(doc().activeElement);
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && i >= 0 && !(e.target.tagName === 'SELECT')) { e.preventDefault(); items[(i + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length].focus(); return; }
      if (e.target.tagName === 'SELECT' && ['Home', 'End'].includes(e.key)) return;
      if (e.key === 'Home' && i >= 0) { e.preventDefault(); items[0].focus(); return; }
      if (e.key === 'End' && i >= 0) { e.preventDefault(); items[items.length - 1].focus(); return; }
      if (e.key === 'Escape' || (e.key === 'Tab' && target && target.rich)) {
        e.preventDefault(); e.stopPropagation();
        if (pop && e.key === 'Escape') { const opener = pop; pop = null; draw(); place(); const k = bar.querySelector('[data-fb="' + opener + '"]'); if (k) k.focus(); return; }
        if (target && target.back) target.back(); else { hide(); if (target) target.focus(); }
      }
    });
    doc().body.appendChild(bar);
  }
  function draw() {
    const t = target, sel = t ? t.range() : null, on = k => !!(t && t.rich && sel && sel[1] > sel[0] && has(t.runs(), sel[0], sel[1], k));
    const off = !(t && t.rich), cf = t && t.fmt ? t.fmt.get() : null;   // a plain box: bold, italic, underline, size and colour cannot be kept in it; a sheet cell keeps the first four for the whole cell
    const b = (face, label, act, cls) => { const x = btn(face, label, act, cls); if (off && !cf && ['bold', 'italic', 'underline', 'strike'].includes(act)) x.disabled = true; if (on(act) || (cf && cf[act])) { x.classList.add('on'); x.setAttribute('aria-pressed', 'true'); } else x.setAttribute('aria-pressed', 'false'); return x; };
    const size = el('select', { class: 'fb-s', 'aria-label': tr('Text size'), title: tr('Text size'), disabled: off ? true : null, onfocus: () => { kept = t && t.range(); }, onchange: e => run('size', e.target.value ? +e.target.value : null) },
      el('option', { value: '' }, tr('Size')), SIZES.map(v => el('option', { value: String(v) }, tr('{n} pt', { n: v }))));
    if (t && t.rich && sel) { const M = split(t.runs(), sel[0], sel[1])[1], s = M.length && M.every(r => r.size === M[0].size) ? M[0].size : null; if (s) size.value = String(s); }
    const fa = bar.contains(doc().activeElement) ? doc().activeElement : null, fkey = fa ? fa.getAttribute('data-fb') || (fa.className === 'fb-s' ? '.fb-s' : null) : null;
    bar.replaceChildren(...[
      b('B', N_('Bold'), 'bold', 'fb-bold'), b('I', N_('Italic'), 'italic', 'fb-it'), b('U', N_('Underline'), 'underline', 'fb-u'), b('S', N_('Strikethrough'), 'strike', 'fb-st'), el('i', { class: 'fb-sep' }),
      b('x²', N_('Superscript'), 'sup'), b('x₂', N_('Subscript'), 'sub'), el('i', { class: 'fb-sep' }),
      btn('Ω', N_('Greek and symbols'), 'symbols', pop === 'symbols' ? 'on' : ''), size,
      Object.assign(btn('A', N_('Colour'), 'colours', 'fb-col' + (pop === 'colours' ? ' on' : '')), { disabled: off }),
      pop === 'symbols' ? el('div', { class: 'fb-pop', role: 'group', 'aria-label': tr('Greek and symbols') }, SYMBOLS.map(c => el('button', { type: 'button', class: 'fb-k', onmousedown: e => e.preventDefault(), onclick: () => run('symbol', c) }, c))) : null,
      pop === 'colours' ? el('div', { class: 'fb-pop', role: 'group', 'aria-label': tr('Colour') },
        COLOURS.map(([c, w]) => { const k = el('button', { type: 'button', class: 'fb-sw', 'aria-label': tr(w), title: tr(w), onmousedown: e => e.preventDefault(), onclick: () => run('colour', c) }); k.style.background = c; return k; }),
        el('label', { class: 'fb-cust', title: tr('Custom colour') }, el('input', { type: 'color', 'aria-label': tr('Custom colour'), value: '#808080', onfocus: () => { kept = t && t.range(); }, onchange: e => { if (HEX.test(e.target.value)) run('colour', e.target.value.toLowerCase()); } })),
        el('button', { type: 'button', class: 'fb-auto', onmousedown: e => e.preventDefault(), onclick: () => run('colour', null) }, tr('Automatic'))) : null].filter(Boolean));
    if (fkey) { const k = bar.querySelector(fkey === '.fb-s' ? '.fb-s' : '[data-fb="' + fkey + '"]'); if (k) k.focus(); }   /* drawn again: the control in use keeps the focus */
  }
  function place() {
    if (!bar || !target) return;
    const r = target.rect(); if (!r) return hide();
    bar.hidden = false;
    const w = bar.offsetWidth || 300, h = bar.offsetHeight || 34, vw = root.innerWidth || 1440;
    let top = r.top - h - 6; if (top < 4) top = r.bottom + 6;
    bar.style.left = Math.max(4, Math.min(vw - w - 4, r.left + r.width / 2 - w / 2)) + 'px';
    bar.style.top = Math.max(4, Math.min(top, (root.innerHeight || 900) - h - 4)) + 'px';
  }
  const controls = () => (bar ? [...bar.querySelectorAll('button, select, input')].filter(x => !x.disabled) : []);
  /* into the bar from the text being edited: the selection is kept, the first control takes the focus */
  function enter(t) { kept = t.range(); show(t); const c = controls()[0]; if (c) c.focus(); }
  function show(t) { if (!bar) make(); if (target !== t) pop = null; target = t; draw(); place(); }
  function hide() { if (bar) { bar.hidden = true; pop = null; } }
  FB.hide = hide;
  FB.shown = () => !!(bar && !bar.hidden);
  FB.target = () => target;
  function run(act, value) {
    const t = target; if (!t) return;
    if (act === 'symbols' || act === 'colours') { const kb = bar && bar.contains(doc().activeElement); if (kb && !kept) kept = t.range(); pop = pop === act ? null : act; draw(); place(); if (kb) { const k = pop ? bar.querySelector('.fb-pop button, .fb-pop input') : bar.querySelector('[data-fb="' + act + '"]'); if (k) k.focus(); } return; }
    const was = bar && bar.contains(doc().activeElement) ? doc().activeElement.getAttribute('data-fb') || (doc().activeElement.className === 'fb-s' ? 'size' : null) : null;
    if (t.fmt && ['bold', 'italic', 'underline', 'strike'].includes(act)) { t.fmt.toggle(act); draw(); place(); if (was) { const k = bar.querySelector('[data-fb="' + was + '"]'); if (k) k.focus(); } return; }   /* a sheet cell: the whole cell */
    const sel = t.range() || kept; kept = was ? sel : null;
    if (!sel) return;
    t.act(act, value, sel);
    if (act === 'symbol' || act === 'colour') pop = null;
    draw(); place();
    /* used from the keyboard: the focus stays in the bar on the same control (or its opener), so more can be done */
    if (was) { const k = bar.querySelector(was === 'size' ? '.fb-s' : act === 'symbol' ? '[data-fb="symbols"]' : act === 'colour' ? '[data-fb="colours"]' : '[data-fb="' + was + '"]'); if (k) k.focus(); }
  }

  let activeFinish = null;
  FB.close = function () { if (activeFinish) { const fn = activeFinish; activeFinish = null; fn(true); } hide(); };
  /* formatted text edited in place: el becomes the editor until Enter, Esc or a click elsewhere */
  FB.edit = function (box, runs, o) {
    const opts = o || {}, base = opts.size || 10;
    let now = tidy(runs), done = false;
    paint(box, now, base);
    box.contentEditable = 'true'; box.classList.add('tfb-ed'); box.setAttribute('role', 'textbox'); box.spellcheck = false;
    const t = {
      rich: true, runs: () => now, range: () => places(box) || (bar && bar.contains(doc().activeElement) ? kept : null), focus: () => box.focus(),
      /* back from the bar to the text, with the selection it had */
      back() { const k = kept; box.focus(); if (k) choose(box, k[0], k[1]); kept = null; },
      rect: () => { const s = doc().getSelection(); if (!s || !s.rangeCount || s.isCollapsed || !box.contains(s.anchorNode)) return box.getBoundingClientRect(); return s.getRangeAt(0).getBoundingClientRect(); },
      act(act, value, sel) {
        const [a, b] = sel;
        if (act === 'symbol') { now = insert(now, a, b, value); paint(box, now, base); box.focus(); choose(box, a + value.length, a + value.length); return; }
        if (!(b > a)) return;
        now = act === 'size' || act === 'colour' ? apply(now, a, b, act, value) : toggle(now, a, b, act);
        paint(box, now, base); box.focus(); choose(box, a, b);
      },
    };
    const finish = keep => { if (done) return; done = true; if (activeFinish === finish) activeFinish = null; off(); hide(); box.contentEditable = 'false'; box.classList.remove('tfb-ed'); if (keep) { if (opts.onDone) opts.onDone(now); } else if (opts.onCancel) opts.onCancel(); };
    activeFinish = finish;
    const keys = e => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); return; }
      /* Alt+F10 or Tab: into the bar; Shift+Tab: the edit is finished (review, 5 Dec: never left open with the focus gone) */
      if ((e.key === 'F10' && e.altKey) || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); enter(t); return; }
      if (e.key === 'Tab' && e.shiftKey) { e.preventDefault(); finish(true); return; }
      const k = (e.ctrlKey || e.metaKey) && !e.altKey ? { b: 'bold', i: 'italic', u: 'underline' }[e.key.toLowerCase()] : null;
      if (k) { e.preventDefault(); const s = places(box); if (s) t.act(k, null, s); draw(); }
    };
    const typed = () => { now = read(box); };
    const paste = e => { e.preventDefault(); const s = places(box) || [plain(now).length, plain(now).length], x = ((e.clipboardData && e.clipboardData.getData('text/plain')) || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 400); now = insert(now, s[0], s[1], x); paint(box, now, base); choose(box, s[0] + x.length, s[0] + x.length); };
    const sel = () => { const s = places(box); if (s && s[1] > s[0]) show(t); else if (target === t && !(bar && bar.contains(doc().activeElement))) hide(); };
    const away = e => { if (box.contains(e.target) || (bar && bar.contains(e.target))) return; finish(true); };
    const off = () => { box.removeEventListener('keydown', keys); box.removeEventListener('input', typed); box.removeEventListener('paste', paste); doc().removeEventListener('selectionchange', sel); doc().removeEventListener('mousedown', away, true); if (target === t) target = null; };
    box.addEventListener('keydown', keys); box.addEventListener('input', typed); box.addEventListener('paste', paste);
    doc().addEventListener('selectionchange', sel); doc().addEventListener('mousedown', away, true);
    box.focus(); choose(box, 0, plain(now).length); show(t);
    return { done: () => finish(true), cancel: () => finish(false), runs: () => now, target: t };
  };

  /* a plain text box: super and subscript as real characters, Greek letters and symbols put in at the cursor */
  FB.input = function (inp, o) {
    if (!inp || inp.dataset.fb) return inp;
    inp.dataset.fb = '1';
    const t = {
      rich: false, fmt: o && o.fmt ? o.fmt : null,   /* a sheet cell: bold, italic, underline and strikethrough for the whole cell (grid.js; 6 Dec 2026) */ runs: () => [{ text: inp.value }], focus: () => inp.focus(),
      range: () => (typeof inp.selectionStart === 'number' ? [inp.selectionStart, inp.selectionEnd] : null),
      rect: () => inp.getBoundingClientRect(),
      act(act, value, sel) {
        const [a, b] = sel, v = inp.value;
        let mid = v.slice(a, b);
        if (act === 'symbol') mid = value; else if (act === 'sup') mid = raise(mid); else if (act === 'sub') mid = lower(mid); else return;
        inp.value = v.slice(0, a) + mid + v.slice(b);
        inp.focus(); inp.setSelectionRange(act === 'symbol' ? a + mid.length : a, a + mid.length);
        inp.dispatchEvent(new root.Event('input', { bubbles: true }));
      },
    };
    const sel = () => { if (doc().activeElement === inp && inp.selectionStart !== inp.selectionEnd) show(t); else if (target === t && !(bar && bar.contains(doc().activeElement))) hide(); };
    inp.addEventListener('select', sel); inp.addEventListener('mouseup', sel); inp.addEventListener('keyup', sel);
    inp.addEventListener('blur', () => setTimeout(() => { if (target === t && doc().activeElement !== inp && !(bar && bar.contains(doc().activeElement))) hide(); }, 0));   /* focus back in the box (a sheet cell redrawn): the bar stays */
    return inp;
  };
})(typeof window !== 'undefined' ? window : globalThis);
