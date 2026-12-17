/* Tally calculator (job calculator, 2 Dec 2026). Built from the released designs: the key calculator of job2d (Scientific
   off by default, Degrees or Radians, Copy result, Insert in a cell) with the key search of job2e (a pick inserts the key and
   clears the field; Esc or a click elsewhere closes the list; "No match" row), and a Probability tab that shows the answers
   of the main engine (probability_calculator, probability_quantile, probability_between; engine 1.21, checked against SciPy).
   Opens as a panel on the right from anywhere: root.TallyCalc.open(). Arithmetic is evaluated by the parser below (no eval).
   Every word goes through tr(); text is placed with textContent. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (root.TALLY_T && root.TALLY_T.tr) || (s => s);
  const eng = () => root.TallyEngineA || null;

  /* ---------- arithmetic: a small parser; nothing is evaluated as code ---------- */
  const fact = n => { if (!Number.isInteger(n) || n < 0 || n > 170) return NaN; let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
  const nCr = (n, k) => (Number.isInteger(n) && Number.isInteger(k) && k >= 0 && k <= n && n <= 170) ? fact(n) / (fact(k) * fact(n - k)) : NaN;
  const nPr = (n, k) => (Number.isInteger(n) && Number.isInteger(k) && k >= 0 && k <= n && n <= 170) ? fact(n) / fact(n - k) : NaN;
  const FN = deg => ({
    sin: x => Math.sin(deg ? x * Math.PI / 180 : x), cos: x => Math.cos(deg ? x * Math.PI / 180 : x), tan: x => Math.tan(deg ? x * Math.PI / 180 : x),
    asin: x => (deg ? 180 / Math.PI : 1) * Math.asin(x), acos: x => (deg ? 180 / Math.PI : 1) * Math.acos(x), atan: x => (deg ? 180 / Math.PI : 1) * Math.atan(x),
    ln: Math.log, log: Math.log10, sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, round: x => Math.round(x),
  });
  /* tokens -> value; returns { ok, value } or { ok: false } */
  function calc(text, deg) {
    const src = String(text).replace(/×/g, '*').replace(/÷/g, '/').replace(/−|–/g, '-').replace(/√/g, 'sqrt').replace(/π/g, 'pi').replace(/\s+/g, '');
    const F = FN(deg); let i = 0;
    const bad = () => { throw new Error('x'); };
    const peek = () => src[i];
    const num = () => { const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i)); if (!m) bad(); i += m[0].length; return parseFloat(m[0]); };
    const word = () => { const m = /^[a-z]+/.exec(src.slice(i)); if (!m) return ''; return m[0]; };
    function primary() {
      const c = peek();
      if (c === '(') { i++; const v = expr(); if (peek() !== ')') bad(); i++; return v; }
      if (c === '-') { i++; return -pow(); }
      if (c === '+') { i++; return pow(); }
      if (/[0-9.]/.test(c || '')) return num();
      const w = word();
      if (w === 'pi') { i += 2; return Math.PI; }
      if (w === 'e') { i += 1; return Math.E; }
      if (w === 'cbrt' || F[w]) { i += w.length; if (peek() !== '(') bad(); i++; const v = expr(); if (peek() !== ')') bad(); i++; return F[w](v); }
      return bad();
    }
    function post() { let v = primary(); while (peek() === '!') { i++; v = fact(v); } if (peek() === '%') { i++; v /= 100; } return v; }
    function pow() { const b = post(); if (peek() === '^') { i++; return Math.pow(b, pow()); } return b; }
    function term() {
      let v = pow();
      for (;;) {
        const c = peek();
        if (c === '*') { i++; v *= pow(); } else if (c === '/') { i++; v /= pow(); }
        else if (src.startsWith('mod', i)) { i += 3; const d = pow(); v = ((v % d) + d) % d; }
        else if (c === 'P') { i++; v = nPr(v, pow()); } else if (c === 'C') { i++; v = nCr(v, pow()); }
        else return v;
      }
    }
    function expr() { let v = term(); for (;;) { const c = peek(); if (c === '+') { i++; v += term(); } else if (c === '-') { i++; v -= term(); } else return v; } }
    try { const v = expr(); if (i !== src.length || !Number.isFinite(v)) return { ok: false }; return { ok: true, value: v }; } catch (e) { return { ok: false }; }
  }
  /* one display rule for both tabs: 10 significant figures (the probability references are matched to 1e-9) */
  const sig = v => String(Number(v.toPrecision(10)));
  /* key presses on a state { expr, result, ok }: a result is carried into the next expression only when it is a number */
  const startsValue = t => /^[0-9.(]|^[a-zπ√]/.test(t);
  function press(st, t) { if (st.result) st.expr = (st.ok && !startsValue(t)) ? st.result : ''; st.result = ''; st.ok = false; st.expr += t; }
  function equals(st) { const r = calc(st.expr, st.deg); st.ok = r.ok; st.result = r.ok ? sig(r.value) : tr('Check the expression'); }
  function back(st) { st.result = ''; st.ok = false; st.expr = st.expr.slice(0, -1); }

  /* ---------- the scientific keys: [shown, text inserted, search names] ---------- */
  const SCI = () => [
    ['sin', 'sin(', 'sine|'], ['cos', 'cos(', 'cosine|'], ['tan', 'tan(', 'tangent|'], ['π', 'π', 'pi|'], ['e', 'e', 'e|euler'],
    ['asin', 'asin(', 'arc sine|inverse sine'], ['acos', 'acos(', 'arc cosine|inverse cosine'], ['atan', 'atan(', 'arc tangent|inverse tangent'], ['ln', 'ln(', 'natural log|logarithm'], ['log', 'log(', 'log base 10|log10 logarithm'],
    ['x²', '^2', 'squared|square'], ['x³', '^3', 'cubed|cube'], ['xʸ', '^', 'power|exponent'], ['10ˣ', '10^', 'ten to the power|'], ['eˣ', 'e^', 'exponential|'],
    ['√', 'sqrt(', 'square root|'], ['∛', 'cbrt(', 'cube root|'], ['ʸ√x', '^(1/', 'y-th root|nth root'], ['n!', '!', 'factorial|'], ['|x|', 'abs(', 'absolute value|modulus'],
    ['nPr', 'P', 'permutations|'], ['nCr', 'C', 'combinations|choose'], ['mod', 'mod', 'modulo|remainder'], ['1/x', '1/', 'reciprocal|inverse'], ['round', 'round(', 'round|rounding'],
  ];
    const BASIC = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '(', ')', '+'];

  /* ---------- the search (job2e): names and aliases, ranked: name starts with, then contains ---------- */
  function search(q, keys) {
    const s = String(q).toLowerCase().trim(); if (!s) return [];
    const hit = [];
    for (const k of keys) { const [nm, al] = k[2].split('|'), name = tr(nm).toLowerCase(); const all = (name + ' ' + (al || '') + ' ' + k[0]).toLowerCase(); if (all.includes(s)) hit.push([name.startsWith(s) || k[0].toLowerCase() === s ? 0 : 1, k, name]); }
    return hit.sort((a, b) => a[0] - b[0]).map(h => ({ key: h[1], name: h[2] }));
  }

  /* ---------- the probability tab: the engine's answers ---------- */
  const DIST_NAMES = () => ({
    normal: tr('Normal'), t: tr('t'), chi_square: tr('Chi-square'), f: tr('F'), beta: tr('Beta'), gamma: tr('Gamma'), lognormal: tr('Lognormal'),
    exponential: tr('Exponential'), uniform: tr('Uniform'), weibull: tr('Weibull'), noncentral_t: tr('Noncentral t'), noncentral_chi_square: tr('Noncentral chi-square'),
    noncentral_f: tr('Noncentral F'), binomial: tr('Binomial'), poisson: tr('Poisson'), negative_binomial: tr('Negative binomial'), hypergeometric: tr('Hypergeometric'),
  });
  const PARAM_NAMES = () => ({ mean: tr('mean'), sd: tr('sd'), df: tr('df'), df1: tr('df1'), df2: tr('df2'), a: tr('a'), b: tr('b'), shape: tr('shape'), scale: tr('scale'), meanlog: tr('meanlog'), sdlog: tr('sdlog'), rate: tr('rate'), min: tr('min'), max: tr('max'), nc: tr('nc'), n: tr('n'), p: tr('p'), successes: tr('successes'), total: tr('total'), marked: tr('marked'), sample: tr('sample') });
  /* Pure: engine answers for one request; used by the panel and by the tests. mode 'x' (value -> areas), 'p' (probability -> value) */
  function probability(A, req) {
    if (!A) return { ok: false };
    const base = { dist: req.dist, params: req.params };
    if (req.mode === 'p') return A.probability_quantile({ ...base, p: req.p, tail: req.tail || 'lower' }, {});
    return A.probability_calculator({ ...base, x: req.x }, {});
  }
  const REASONS = () => ({ bad_parameter: tr('Check the numbers entered for this distribution.'), bad_x: tr('Enter a number for the value.'), bad_p: tr('The probability must be above 0 and below 1.'), request_missing: tr('Fill in every box.'), outside_computable_range: tr('These numbers are outside what can be worked out.') });

  /* ---------- the panel ---------- */
  let panel = null;
  function el(tag, attrs, ...kids) {
    const n = root.document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined || v === false) continue; if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'text') n.textContent = v; else n.setAttribute(k === 'class' ? 'class' : k, v); }
    for (const c of kids.flat()) if (c) n.append(c);
    return n;
  }
  function build() {
    const st = { expr: '', result: '', sci: false, deg: true, tab: 'calc' };
    const disp1 = el('div', { class: 'tc-expr', 'aria-live': 'polite' }), disp2 = el('div', { class: 'tc-res' });
    const body = el('div', { class: 'tc-body' });
    const paint = () => { disp1.textContent = st.expr; disp2.textContent = st.result; };
    const add = t => { press(st, t); paint(); };
    const equalsKey = () => { equals(st); paint(); };
    const key = (label, onclick, cls) => el('button', { type: 'button', class: 'tc-key ' + (cls || ''), onclick, text: label });
    function calcView() {
      const wrap = el('div');
      const top = el('div', { class: 'tc-row' },
        key(tr('Scientific'), () => { st.sci = !st.sci; render(); }, st.sci ? 'on' : ''),
        el('span', { class: 'tc-fill' }),
        st.sci ? key(tr('Degrees'), () => { st.deg = true; render(); }, st.deg ? 'on' : '') : null,
        st.sci ? key(tr('Radians'), () => { st.deg = false; render(); }, st.deg ? '' : 'on') : null);
      wrap.append(top, el('div', { class: 'tc-display' }, disp1, disp2));
      if (st.sci) {
        const grid = el('div', { class: 'tc-grid5' }); const keys = SCI();
        for (const k of keys) grid.append(key(k[0], () => add(k[1])));
        const box = el('input', { type: 'search', class: 'tc-search', placeholder: tr('Search keys'), 'aria-label': tr('Search keys') });
        const list = el('div', { class: 'tc-results', role: 'listbox', hidden: '' });
        const closeList = () => { list.hidden = true; list.textContent = ''; };
        const pick = k => { add(k[1]); box.value = ''; closeList(); };
        const fill = () => {
          const hits = search(box.value, keys); list.textContent = ''; if (!box.value.trim()) return closeList();
          list.hidden = false;
          if (!hits.length) list.append(el('div', { class: 'tc-none', text: tr('No match') }));
          hits.forEach((h, n) => list.append(el('button', { type: 'button', role: 'option', class: 'tc-hit' + (n === 0 ? ' first' : ''), onclick: () => pick(h.key) }, el('span', { class: 'tc-glyph', text: h.key[0] }), el('span', { text: h.name }))));
        };
        box.addEventListener('input', fill);
        box.addEventListener('keydown', e => { if (e.key === 'Enter') { const h = search(box.value, keys)[0]; if (h) { e.preventDefault(); pick(h.key); } } else if (e.key === 'Escape') { e.stopPropagation(); closeList(); } });
        panel.addEventListener('pointerdown', e => { if (!list.contains(e.target) && e.target !== box) closeList(); });
        wrap.append(grid, el('div', { class: 'tc-searchwrap' }, box, list));
      }
      const g = el('div', { class: 'tc-grid4' });
      for (const b of BASIC) g.append(key(b, () => add(b), /[÷×−+]/.test(b) ? 'op' : ''));
      g.append(key('C', () => { st.expr = ''; st.result = ''; paint(); }, 'op'), key('⌫', () => { back(st); paint(); }, 'op'));
      wrap.append(g, key('=', equalsKey, 'eq'));
      const cell = root.TallyCalc && root.TallyCalc.insert;
      wrap.append(el('div', { class: 'tc-row' },
        key(tr('Copy result'), () => { if (st.result && st.ok && root.navigator && root.navigator.clipboard) root.navigator.clipboard.writeText(st.result).catch(() => {}); }, 'wide'),
        cell ? key(tr('Insert in cell'), () => { if (st.result && st.ok) cell(st.result); }, 'wide') : null));
      paint(); return wrap;
    }
    function probView() {
      const A = eng(), wrap = el('div', { class: 'tc-prob' });
      if (!A) { wrap.append(el('p', { text: tr('The statistics engine is not ready yet.') })); return wrap; }
      const fam = A.probability_families({}).families, names = DIST_NAMES(), pn = PARAM_NAMES();
      const sel = el('select', { 'aria-label': tr('Distribution') }, fam.map(f => el('option', { value: f.dist, text: names[f.dist] || f.dist })));
      sel.value = st.dist || 'normal';
      const fields = el('div', { class: 'tc-fields' }), out = el('div', { class: 'tc-out', 'aria-live': 'polite' });
      const vals = st.vals || (st.vals = {});
      const inputs = {};
      const read = () => {
        const f = fam.find(x => x.dist === sel.value), params = {};
        for (const p of f.params) { const t = (inputs[p.name].value || '').trim(); if (t !== '') params[p.name] = Number(t); }
        return { f, params };
      };
      const compute = () => {
        st.dist = sel.value; out.textContent = '';
        const { f, params } = read(); const xi = Number(inputs.__x.value), pi = Number(inputs.__p.value);
        const rows = [];
        const a = inputs.__x.value.trim() === '' ? null : probability(A, { dist: f.dist, params, x: xi, mode: 'x' });
        const q = inputs.__p.value.trim() === '' ? null : probability(A, { dist: f.dist, params, p: pi, mode: 'p' });
        for (const r of [a, q]) if (r && !r.ok) { out.append(el('p', { class: 'tc-note', text: REASONS()[r.reason] || tr('Check the numbers entered.') })); return; }
        const fmt = v => (v === null || v === undefined) ? '' : sig(v);
        if (a) { rows.push([f.discrete ? tr('Probability of exactly this') : tr('Density'), fmt(a.density)], [tr('Lower tail, P(X ≤ x)'), fmt(a.lower)], [tr('Upper tail, P(X > x)'), fmt(a.upper)]); }
        if (q) rows.push([tr('Value for this lower probability'), fmt(q.x)]);
        if (rows.length) out.append(el('table', { class: 'tc-table' }, el('tbody', {}, rows.map(r => el('tr', {}, el('th', { scope: 'row', text: r[0] }), el('td', { text: r[1] }))))));
      };
      const mk = (name, label, def) => { const inp = el('input', { type: 'text', inputmode: 'decimal', 'aria-label': label, value: vals[name] !== undefined ? vals[name] : (def === undefined ? '' : String(def)) }); inp.addEventListener('input', () => { vals[name] = inp.value; compute(); }); inputs[name] = inp; return el('label', { class: 'tc-field' }, el('span', { text: label }), inp); };
      const drawFields = () => {
        fields.textContent = ''; const f = fam.find(x => x.dist === sel.value);
        for (const p of f.params) fields.append(mk(p.name, pn[p.name] || p.name, p.default));
        fields.append(mk('__x', tr('Value x')), mk('__p', tr('Probability p')));
      };
      sel.addEventListener('change', () => { for (const k of Object.keys(vals)) delete vals[k]; st.dist = sel.value; drawFields(); compute(); });
      drawFields(); wrap.append(sel, fields, out); compute(); return wrap;
    }
    function render() {
      body.textContent = ''; body.append(st.tab === 'calc' ? calcView() : probView());
      tabs.calc.classList.toggle('on', st.tab === 'calc'); tabs.prob.classList.toggle('on', st.tab === 'prob');
    }
    const tabs = { calc: key(tr('Calculator'), () => { st.tab = 'calc'; render(); }, 'tab'), prob: key(tr('Probability'), () => { st.tab = 'prob'; render(); }, 'tab') };
    const close = key(tr('Close'), () => api.close(), 'close');
    panel = el('aside', { class: 'tc-panel', role: 'dialog', 'aria-label': tr('Calculator') }, el('div', { class: 'tc-row tc-head' }, tabs.calc, tabs.prob, el('span', { class: 'tc-fill' }), close), body);
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') api.close(); });
    root.document.body.append(panel); render(); return panel;
  }
  const api = {
    open() { if (!root.document) return null; if (!panel) build(); panel.hidden = false; const f = panel.querySelector('button'); if (f) f.focus(); return panel; },
    close() { if (panel) { panel.remove(); panel = null; } },
    isOpen() { return !!panel; },
    calc, probability, search, press, equals, back, sig, insert: null,
  };
  root.TallyCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
