/* Tally figures: a formula drawn as an equation (NOTES-F3.md, "Equation approach" and "Equation tree").
   TallyFigures.equation(desc, style) -> { ok, svg, w, h, latex, text } (w and h in mm), or { ok: false, message }.
   desc is { name, expr, units } with expr a tree, or a typed line such as "ratio = (A - B) / sqrt(n)".
   The typed line is read by the small reader below: no eval, no Function. Nothing here works a formula out.
   The drawing uses only what export.js reads (text, rect, path) in Inter, so PDF text stays text.
   Glyph heights below are bounds only (font units, Inter 4.0, OFL-1.1, Copyright (c) 2016 The Inter Project Authors);
   no outlines are copied. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const UPM = 2048, MIN_PT = 6;
  // highest and lowest point of each glyph (regular face)
  const INK = {33:[1490,-13],34:[1490,923],35:[1490,0],36:[1708,-218],37:[1514,-29],38:[1504,-20],39:[1490,923],40:[1581,-279],41:[1581,-279],42:[1490,652],43:[1066,100],44:[208,-359],45:[719,553],46:[257,-13],47:[1560,-224],48:[1510,-20],49:[1490,0],50:[1510,0],51:[1510,-20],52:[1490,0],53:[1490,-20],54:[1510,-20],55:[1490,0],56:[1510,-20],57:[1513,-20],58:[1066,-13],59:[1066,-359],60:[1122,44],61:[883,283],62:[1122,44],63:[1510,-13],64:[1438,-395],65:[1490,0],66:[1490,0],67:[1510,-20],68:[1490,0],69:[1490,0],70:[1490,0],71:[1510,-20],72:[1490,0],73:[1490,0],74:[1490,-20],75:[1490,0],76:[1490,0],77:[1490,0],78:[1490,0],79:[1510,-20],80:[1490,0],81:[1510,-140],82:[1490,0],83:[1510,-26],84:[1490,0],85:[1490,-24],86:[1490,0],87:[1490,0],88:[1490,0],89:[1490,0],90:[1490,0],91:[1581,-279],92:[1560,-224],93:[1581,-279],94:[1443,814],95:[0,-166],96:[1558,1264],97:[1132,-26],98:[1490,-24],99:[1132,-24],100:[1490,-24],101:[1132,-24],102:[1560,0],103:[1132,-442],104:[1490,0],105:[1539,0],106:[1539,-418],107:[1490,0],108:[1490,0],109:[1138,0],110:[1132,0],111:[1132,-24],112:[1132,-418],113:[1132,-418],114:[1134,0],115:[1132,-24],116:[1384,-14],117:[1118,-14],118:[1118,0],119:[1118,0],120:[1118,0],121:[1118,-426],122:[1118,0],123:[1581,-279],124:[1970,-480],125:[1581,-279],126:[780,400],176:[1502,829],177:[1121,69],181:[1118,-418],183:[843,573],215:[1054,112],247:[1095,72],913:[1490,0],914:[1490,0],915:[1490,0],916:[1490,0],917:[1490,0],918:[1490,0],919:[1490,0],920:[1510,-20],921:[1490,0],922:[1490,0],923:[1490,0],924:[1490,0],925:[1490,0],926:[1490,0],927:[1510,-20],928:[1490,0],929:[1490,0],931:[1490,0],932:[1490,0],933:[1490,0],934:[1555,-65],935:[1490,0],936:[1490,0],937:[1510,0],945:[1132,-24],946:[1510,-418],947:[1118,-418],948:[1490,-24],949:[1132,-20],950:[1490,-287],951:[1132,-418],952:[1514,-24],953:[1118,-8],954:[1118,0],955:[1514,-24],956:[1118,-418],957:[1126,0],958:[1490,-287],959:[1132,-24],960:[1118,-8],961:[1132,-418],962:[1132,-287],963:[1118,-24],964:[1118,-14],965:[1118,-20],966:[1138,-418],967:[1128,-418],968:[1384,-418],969:[1118,-16],8722:[669,497],8242:[1490,951]};
  // advance widths of the italic face where they differ from the regular face (Greek only; Latin and digits agree)
  const ITALIC_W = {915:1185,916:1395,923:1413,926:1345,928:1522,931:1413,934:1802,936:1803,937:1568,945:1360,946:1221,948:1196,949:1099,950:1044,951:1212,952:1271,955:1313,956:1202,958:1145,960:1241,961:1254,962:1165,963:1280,964:955,965:1211,966:1476,967:1169,968:1594,969:1648};
  const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω' };
  const GREEK_TEX = {}; for (const k of Object.keys(GREEK)) GREEK_TEX[GREEK[k]] = '\\' + k;
  // functions the reader knows: least and most arguments
  const FUNCS = { ln: [1, 1], log: [1, 2], exp: [1, 1], mean: [1, 1], sum: [1, 1], abs: [1, 1], sd: [1, 1], sem: [1, 1], var: [1, 1], median: [1, 1], count: [1, 1], min: [1, 8], max: [1, 8], sin: [1, 1], cos: [1, 1], tan: [1, 1], round: [1, 2], floor: [1, 1], ceil: [1, 1] };
  const SHORT = { sqrt: 1, cbrt: 1, root: 2, log10: 1, log2: 1 };   // typed forms that become root or log
  const TEX_OWN = ['sin', 'cos', 'tan', 'min', 'max'];
  const LIMIT = { chars: 500, depth: 40, nodes: 200, name: 60, units: 30 };
  const WORDS = {
    empty: 'Type a formula, for example ratio = (A - B) / sqrt(n).',
    long: 'This formula is too long. The limit is 500 characters.',
    deep: 'This formula has too many brackets inside each other.',
    big: 'This formula has too many parts.',
    char: 'We cannot read "{0}" at position {1}.',
    open: 'A bracket is not closed.',
    early: 'The formula stops too early.',
    extra: 'We did not expect "{0}" at position {1}.',
    fn: 'We do not know the function "{0}".',
    args: 'The function "{0}" has the wrong number of values in its brackets.',
    equals: 'A formula has one equals sign, after its name.',
    name: 'A name cannot contain "{0}".',
    noName: 'A name is missing.',
    longName: 'A name is too long. The limit is 60 characters.',
    units: 'Units cannot contain "{0}".',
    glyph: 'The figure font has no character "{0}".',
    tree: 'This formula description is not one we can read.',
    failed: 'This formula could not be drawn.',
  };
  const say = (code, a, b) => WORDS[code].replace('{0}', a === undefined ? '' : a).replace('{1}', b === undefined ? '' : b);
  const stop = (code, a, b) => Object.assign(new Error(say(code, a, b)), { plain: true, code });
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const IDENT = /^\p{L}[\p{L}\p{N}_]*$/u, PLAIN_NUM = /^\d+(?:\.\d+)?$/;

  /* ---------- names, numbers ---------- */
  function nameOk(raw, lhs) {
    if (typeof raw !== 'string') throw stop('tree');
    const s = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!s) throw stop('noName');
    if ([...s].length > LIMIT.name) throw stop('longName');
    const bad = /[\p{C}\p{M}\[\]]/u.exec(s) || (lhs ? /[=()]/.exec(s) : null);
    if (bad) throw stop('name', /[\p{C}\p{M}]/u.test(bad[0]) ? 'U+' + bad[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0') : bad[0]);
    const miss = F.text.unsupported(s);
    if (miss.length) throw stop('glyph', miss[0]);
    return s;
  }
  function unitsOk(raw) {
    if (raw === undefined || raw === null || raw === '') return '';
    if (typeof raw !== 'string') throw stop('tree');
    const s = raw.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/μ/g, 'µ');
    if (!s) return '';
    if ([...s].length > LIMIT.units) throw stop('units', s.slice(0, 12) + '…');
    const bad = /[^A-Za-z0-9 .\/·*^%°µΩ−-]/u.exec(s);
    if (bad) throw stop('units', bad[0]);
    return s;
  }
  /* A number as typed: digits stay as they are; 1e-3 becomes 1 × 10^-3; a minus sign becomes its own node. */
  function numNode(lex) {
    const m = /^([+\-−]?)(\d+(?:\.\d+)?|\.\d+)(?:[eE]([+\-−]?)(\d+))?$/.exec(lex);
    if (!m || lex.length > 30) throw stop('tree');
    let n = { t: 'num', v: m[2][0] === '.' ? '0' + m[2] : m[2] };
    if (m[4] !== undefined) { const e = { t: 'num', v: String(Number(m[4])) }; n = { t: 'op', op: '*', a: n, b: { t: 'pow', a: { t: 'num', v: '10' }, b: m[3] && m[3] !== '+' ? { t: 'neg', a: e } : e } }; }
    return m[1] && m[1] !== '+' ? { t: 'neg', a: n } : n;
  }

  /* ---------- the tree: checked and put into one form ---------- */
  function clean(node, depth, count) {
    if (++count.n > LIMIT.nodes) throw stop('big');
    if (typeof node === 'number') { if (!Number.isFinite(node)) throw stop('tree'); return clean({ t: 'num', v: String(node) }, depth, count); }
    if (!isObj(node)) throw stop('tree');
    const sub = k => clean(node[k], depth + 1, count);
    switch (node.t) {
      case 'num': {
        const v = typeof node.v === 'number' && Number.isFinite(node.v) ? String(node.v) : node.v;
        if (typeof v !== 'string') throw stop('tree');
        return PLAIN_NUM.test(v) && v.length <= 30 ? { t: 'num', v } : numNode(v);
      }
      case 'col': return { t: 'col', name: nameOk(node.name, false) };
      case 'op': if (!['+', '-', '*', '/'].includes(node.op)) throw stop('tree'); return { t: 'op', op: node.op, a: sub('a'), b: sub('b') };
      case 'neg': return { t: 'neg', a: sub('a') };
      case 'pow': return { t: 'pow', a: sub('a'), b: sub('b') };
      case 'root': return node.n === undefined || node.n === null ? { t: 'root', a: sub('a') } : { t: 'root', a: sub('a'), n: sub('n') };
      case 'fn': {
        const lim = typeof node.name === 'string' && Object.prototype.hasOwnProperty.call(FUNCS, node.name) ? FUNCS[node.name] : null;
        if (!lim) throw stop('fn', typeof node.name === 'string' ? node.name.slice(0, 20) : '?');
        if (!Array.isArray(node.args) || node.args.length < lim[0] || node.args.length > lim[1]) throw stop('args', node.name);
        return { t: 'fn', name: node.name, args: node.args.map(a => clean(a, depth + 1, count)) };
      }
      default: throw stop('tree');
    }
  }

  /* ---------- the reader for a typed line ---------- */
  function tokens(src, base) {
    const out = [], re = /\s+|(\d+(?:\.\d+)?(?:[eE][+\-−]?\d+)?|\.\d+(?:[eE][+\-−]?\d+)?)|(\p{L}[\p{L}\p{N}_]*)|\[([^\[\]]*)\]|([+\-−*×·\/÷^(),])/uy;
    let at = 0;
    while (at < src.length) {
      re.lastIndex = at;
      const m = re.exec(src);
      if (!m) { const ch = String.fromCodePoint(src.codePointAt(at)); throw stop(ch === '[' ? 'open' : 'char', ch, base + at + 1); }
      if (m[1] !== undefined) out.push({ k: 'num', v: m[1], at: base + at });
      else if (m[2] !== undefined) out.push({ k: 'id', v: m[2], at: base + at });
      else if (m[3] !== undefined) out.push({ k: 'name', v: m[3], at: base + at });
      else if (m[4] !== undefined) out.push({ k: { '−': '-', '×': '*', '·': '*', '÷': '/' }[m[4]] || m[4], v: m[4], at: base + at });
      at = re.lastIndex;
    }
    return out;
  }
  function readExpr(src, base) {
    const tk = tokens(src, base);
    let i = 0, depth = 0;
    const peek = () => tk[i], is = k => i < tk.length && tk[i].k === k;
    const fail = () => { throw (i < tk.length ? stop('extra', tk[i].v, tk[i].at + 1) : stop('early')); };
    const down = fn => { if (++depth > LIMIT.depth) throw stop('deep'); const r = fn(); depth--; return r; };
    function sum() {
      let a = term();
      while (is('+') || is('-')) { const op = tk[i++].k; a = { t: 'op', op, a, b: term() }; }
      return a;
    }
    function term() {
      let a = unary(), wasNum = i > 0 && tk[i - 1].k === 'num';
      for (;;) {
        if (is('*') || is('/')) { const op = tk[i++].k; a = { t: 'op', op, a, b: unary() }; wasNum = false; }
        else if (wasNum && (is('id') || is('name') || is('('))) { a = { t: 'op', op: '*', a, b: unary() }; wasNum = false; }   // 2x, 2(a + b)
        else return a;
      }
    }
    function unary() { return is('-') ? down(() => { i++; return { t: 'neg', a: unary() }; }) : power(); }
    function power() {
      const a = atom();
      if (!is('^')) return a;
      i++;
      return { t: 'pow', a, b: down(unary) };
    }
    function args(name, open) {
      const list = [];
      i++;
      if (!is(')')) for (;;) { list.push(down(sum)); if (is(',')) i++; else break; }
      if (!is(')')) { if (i < tk.length) fail(); throw stop('open'); }
      i++;
      const want = SHORT[name] || FUNCS[name];
      if (SHORT[name] ? list.length !== want : list.length < want[0] || list.length > want[1]) throw stop('args', name);
      void open;
      return list;
    }
    function atom() {
      const t = peek();
      if (!t) throw stop('early');
      if (t.k === 'num') { i++; return numNode(t.v); }
      if (t.k === 'name') { i++; return { t: 'col', name: t.v }; }
      if (t.k === 'id') {
        i++;
        if (!is('(')) return { t: 'col', name: t.v };
        const n = t.v;
        if (!Object.prototype.hasOwnProperty.call(FUNCS, n) && !Object.prototype.hasOwnProperty.call(SHORT, n)) throw stop('fn', n);
        const a = args(n, t);
        if (n === 'sqrt') return { t: 'root', a: a[0] };
        if (n === 'cbrt') return { t: 'root', a: a[0], n: { t: 'num', v: '3' } };
        if (n === 'root') return { t: 'root', a: a[0], n: a[1] };
        if (n === 'log10' || n === 'log2') return { t: 'fn', name: 'log', args: [a[0], { t: 'num', v: n.slice(3) }] };
        return { t: 'fn', name: n, args: a };
      }
      if (t.k === '(') { i++; const e = down(sum); if (!is(')')) { if (i < tk.length) fail(); throw stop('open'); } i++; return e; }
      return fail();
    }
    if (!tk.length) throw stop('early');
    const e = sum();
    if (i < tk.length) fail();
    return e;
  }
  /* "name (units) = expression", or an expression alone. Gives { name, units, expr }, or throws a plain message. */
  function read(line) {
    if (typeof line !== 'string') throw stop('tree');
    const s = line.normalize('NFC');
    if (!s.trim()) throw stop('empty');
    if (s.length > LIMIT.chars) throw stop('long');
    const eq = s.indexOf('=');
    if (eq < 0) return { name: null, units: '', expr: readExpr(s, 0) };
    if (s.indexOf('=', eq + 1) >= 0) throw stop('equals');
    const m = /^(.*?)(?:\(([^()]*)\))?\s*$/.exec(s.slice(0, eq));
    return { name: m[1], units: m[2] === undefined ? '' : m[2], expr: readExpr(s.slice(eq + 1), eq + 1) };
  }
  /* One checked description from a typed line or from { name, expr, units }. */
  function describe(input) {
    const d = typeof input === 'string' ? read(input) : input;
    if (!isObj(d)) throw stop('tree');
    const hasName = !(d.name === undefined || d.name === null);
    const out = { name: hasName ? nameOk(d.name, true) : null, units: unitsOk(d.units), expr: clean(d.expr, 0, { n: 0 }) };
    if (out.units && !out.name) throw stop('noName');
    return out;
  }

  /* ---------- brackets: one rule for the drawing, LaTeX and plain text ---------- */
  const isAdd = n => n.t === 'op' && (n.op === '+' || n.op === '-');
  const isMul = n => n.t === 'op' && n.op === '*';
  const isDiv = n => n.t === 'op' && n.op === '/';
  /* Does `child` need brackets at `side` of `parent`? `flat` is true where a division is written on one line. */
  function wrap(parent, side, child, flat) {
    const div = isDiv(child) && flat;   // a drawn fraction holds itself together
    if (parent.t === 'op') {
      if (parent.op === '+') return side === 'b' && child.t === 'neg';
      if (parent.op === '-') return side === 'b' && (isAdd(child) || child.t === 'neg');
      if (parent.op === '*') return isAdd(child) || (side === 'b' && (child.t === 'neg' || isMul(child) || div));
      if (!flat) return false;   // numerator and denominator of a drawn fraction
      return isAdd(child) || (side === 'b' && (child.t === 'neg' || isMul(child) || isDiv(child)));
    }
    if (parent.t === 'neg') return isAdd(child) || isMul(child) || child.t === 'neg' || div;
    if (parent.t === 'pow' && side === 'a') return !(child.t === 'num' || child.t === 'col' || (child.t === 'fn' && (child.name === 'mean' || child.name === 'abs')));
    if (parent.t === 'fn' && parent.name === 'sum') return isAdd(child) || child.t === 'neg';
    return false;
  }
  /* 2x, 2(a + b) and kt are written without a sign; everything else gets a multiplication sign. */
  const letter = n => (n.t === 'col' && symbol(n.name).base.one) || (n.t === 'pow' && n.a.t === 'col' && symbol(n.a.name).base.one);
  const joined = n => isMul(n) && (n.a.t === 'num'
    ? n.b.t === 'col' || n.b.t === 'root' || n.b.t === 'fn' || isAdd(n.b) || (n.b.t === 'pow' && n.b.a.t === 'col')
    : ((n.a.t === 'col' && symbol(n.a.name).base.one) || (n.a.t === 'neg' && n.a.a.t === 'col' && symbol(n.a.a.name).base.one) || (joined(n.a) && (n.a.a.t !== 'num' || letter(n.a.b)))) && letter(n.b));
  const hasTall = n => n.t === 'root' || isDiv(n) || (n.t === 'fn' ? n.args.some(hasTall) : ['a', 'b'].some(k => n[k] && hasTall(n[k])));
  /* A name as it is set: a base and perhaps one subscript; a single letter is italic, a word upright. */
  function symbol(name) {
    const m = /^([\p{L}\p{N}]+)_([\p{L}\p{N}]+)$/u.exec(name), part = p => {
      const g = Object.prototype.hasOwnProperty.call(GREEK, p) ? GREEK[p] : p, one = [...g].length === 1 && /^\p{L}$/u.test(g);
      return { str: g, italic: one && !/^[Α-Ω]$/.test(g), one };
    };
    return m ? { base: part(m[1]), sub: part(m[2]) } : { base: part(name), sub: null };
  }

  /* ---------- plain text ---------- */
  const RESERVED = n => Object.prototype.hasOwnProperty.call(FUNCS, n) || Object.prototype.hasOwnProperty.call(SHORT, n);
  function toText(n) {
    const w = (p, side) => { const c = p[side], s = toText(c); return wrap(p, side, c, true) ? '(' + s + ')' : s; };
    switch (n.t) {
      case 'num': return n.v;
      case 'col': return IDENT.test(n.name) && !RESERVED(n.name) ? n.name : '[' + n.name + ']';
      case 'op': return w(n, 'a') + ' ' + n.op + ' ' + w(n, 'b');
      case 'neg': return '-' + w(n, 'a');
      case 'pow': { const e = n.b, bare = x => x.t === 'num' || x.t === 'col' || x.t === 'root' || x.t === 'fn' || x.t === 'pow' || (x.t === 'neg' && bare(x.a)); return w(n, 'a') + '^' + (bare(e) ? toText(e) : '(' + toText(e) + ')'); }
      case 'root': return n.n ? 'root(' + toText(n.a) + ', ' + toText(n.n) + ')' : 'sqrt(' + toText(n.a) + ')';
      default: return n.name + '(' + n.args.map(toText).join(', ') + ')';
    }
  }

  /* ---------- LaTeX (needs amsmath for \text and \operatorname) ---------- */
  const TEX_TEXT = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '$': '\\$', '&': '\\&', '#': '\\#', '%': '\\%', '_': '\\_', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}', '<': '\\textless{}', '>': '\\textgreater{}', '|': '\\textbar{}', '"': "''",
    'µ': '$\\mu$', '°': '$^{\\circ}$', '×': '$\\times$', '−': '$-$', '·': '$\\cdot$', '±': '$\\pm$' };
  const texText = s => { let o = ''; for (const ch of s) o += TEX_TEXT[ch] || (GREEK_TEX[ch] ? '$' + GREEK_TEX[ch] + '$' : ch); return o; };   // one pass: nothing is escaped twice
  const texPart = p => GREEK_TEX[p.str] || (p.one && /^[A-Za-z]$/.test(p.str) ? p.str : /^\d+$/.test(p.str) ? p.str : '\\text{' + texText(p.str) + '}');
  const texName = name => { const s = symbol(name); return texPart(s.base) + (s.sub ? '_{' + texPart(s.sub) + '}' : ''); };
  function texUnits(u) {
    let o = '';
    for (const part of u.split(/(\^[-−]?\d+)/)) {
      if (/^\^[-−]?\d+$/.test(part)) { o += '^{' + part.slice(1).replace('−', '-') + '}'; continue; }
      for (const ch of part) o += { ' ': '\\ ', '·': '\\cdot ', '*': '\\cdot ', '%': '\\%', '°': '^{\\circ}', 'µ': '\\mu ', 'Ω': '\\Omega ', '−': '-', '^': '\\char94 ' }[ch] || ch;
    }
    return '\\mathrm{' + o + '}';
  }
  function toTex(n, script) {
    const br = s => '\\left(' + s + '\\right)';
    const w = (p, side, flat) => { const c = p[side], s = toTex(c, script); return wrap(p, side, c, flat) ? br(s) : s; };
    switch (n.t) {
      case 'num': return n.v;
      case 'col': return texName(n.name);
      case 'op':
        if (n.op === '/') return script ? w(n, 'a', true) + '/' + w(n, 'b', true) : '\\frac{' + toTex(n.a, script) + '}{' + toTex(n.b, script) + '}';
        if (n.op === '*') return joined(n) ? w(n, 'a', script) + (isAdd(n.b) ? '' : letter(n.b) ? ' ' : '\\,') + w(n, 'b', script) : w(n, 'a', script) + ' \\times ' + w(n, 'b', script);
        return w(n, 'a', script) + ' ' + n.op + ' ' + w(n, 'b', script);
      case 'neg': return '-' + w(n, 'a', script);
      case 'pow': return '{' + w(n, 'a', script) + '}^{' + toTex(n.b, true) + '}';
      case 'root': return '\\sqrt' + (n.n ? '[' + toTex(n.n, true) + ']' : '') + '{' + toTex(n.a, script) + '}';
      default: {
        const a = n.args.map(x => toTex(x, script));
        if (n.name === 'mean') return '\\overline{' + a[0] + '}';
        if (n.name === 'abs') return '\\left|' + a[0] + '\\right|';
        if (n.name === 'sum') return '\\sum ' + (wrap(n, 'a', n.args[0], script) ? br(a[0]) : a[0]);
        if (n.name === 'exp') return script || hasTall(n.args[0]) ? '\\exp' + br(a[0]) : '\\mathrm{e}^{' + toTex(n.args[0], true) + '}';
        if (n.name === 'ln') return '\\ln' + br(a[0]);
        if (n.name === 'log') return '\\log' + (a[1] !== undefined ? '_{' + toTex(n.args[1], true) + '}' : '') + br(a[0]);
        return (TEX_OWN.includes(n.name) ? '\\' + n.name : '\\operatorname{' + n.name + '}') + br(a.join(', '));
      }
    }
  }

  /* ---------- layout: boxes on a baseline (pt; y grows downwards; a = height above, d = depth below) ---------- */
  const widthOf = (str, z, italic) => { const W = F.fontMetrics.regular; let w = 0; for (const ch of str) { const c = ch.codePointAt(0), v = (italic && ITALIC_W[c]) || W.widths[c]; w += v === undefined ? W.missing : v; } return w / UPM * z; };
  function tb(str, z, italic) {
    let hi = -Infinity, lo = Infinity;
    for (const ch of str) { const k = INK[ch.codePointAt(0)] || [1484, ch === ' ' ? 0 : -425]; if (ch !== ' ') { hi = Math.max(hi, k[0]); lo = Math.min(lo, k[1]); } }
    if (hi === -Infinity) { hi = 0; lo = 0; }
    const a = hi / UPM * z, d = Math.max(0, -lo / UPM * z), w = widthOf(str, z, italic);
    return { w, a, d, items: [{ k: 't', x: 0, y: 0, s: str, z, i: !!italic, w, a, d: -lo / UPM * z }] };
  }
  const moved = (it, dx, dy) => (it.k === 'p' ? Object.assign({}, it, { c: it.c.map(c => c.map((v, j) => (j === 0 ? v : v + (j % 2 ? dx : dy)))) }) : Object.assign({}, it, { x: it.x + dx, y: it.y + dy }));
  const shift = (b, dx, dy) => ({ w: b.w, a: b.a - dy, d: b.d + dy, items: b.items.map(it => moved(it, dx, dy)) });
  function row(parts) {
    let x = 0, a = 0, d = 0; const items = [];
    for (const p of parts) { if (typeof p === 'number') { x += p; continue; } for (const it of p.items) items.push(moved(it, x, 0)); x += p.w; a = Math.max(a, p.a); d = Math.max(d, p.d); }
    return { w: x, a, d, items };
  }
  const rule = z => Math.max(0.4, 0.06 * z), AXIS = 0.333;   // the maths axis: the middle of the minus sign
  const line = (c, sw) => ({ k: 'p', c, sw });
  function fraction(n, dn, z) {
    const t = rule(z), gap = 0.16 * z, w = Math.max(n.w, dn.w) + 0.2 * z, y = -AXIS * z;
    const ny = y - t / 2 - gap - n.d, dy = y + t / 2 + gap + dn.a;
    const items = [...n.items.map(it => moved(it, (w - n.w) / 2, ny)), ...dn.items.map(it => moved(it, (w - dn.w) / 2, dy)), { k: 'r', x: 0, y: y - t / 2, w, h: t }];
    return row([0.06 * z, { w, a: n.a - ny, d: dy + dn.d, items }, 0.06 * z]);
  }
  function scripts(base, sup, sub, z) {
    let up = 0, down = 0;
    if (sup) up = Math.max(0.38 * z, base.a - 0.3 * z, sup.d + 0.2 * z);
    if (sub) down = Math.max(0.18 * z, base.d + 0.1 * z, sub.a - 0.45 * z);
    if (sup && sub) { const short = 0.1 * z - ((down - sub.a) + (up - sup.d)); if (short > 0) { up += short / 2; down += short / 2; } }
    const x = base.w + 0.04 * z, items = [...base.items];
    let w = base.w, a = base.a, d = base.d;
    if (sup) { items.push(...sup.items.map(it => moved(it, x, -up))); w = Math.max(w, x + sup.w); a = Math.max(a, up + sup.a); }
    if (sub) { items.push(...sub.items.map(it => moved(it, x, down))); w = Math.max(w, x + sub.w); d = Math.max(d, down + sub.d); }
    return { w: w + 0.03 * z, a, d, items };
  }
  function radical(body, idx, z) {
    const t = rule(z), top = -(body.a + 0.1 * z + t), bot = Math.max(body.d, 0.03 * z), ym = top + 0.62 * (bot - top);
    let x0 = 0, items = [];
    if (idx) { x0 = Math.max(0, idx.w - 0.3 * z); items = idx.items.map(it => moved(it, x0 + 0.3 * z - idx.w, ym - 0.14 * z - idx.d)); }
    const bx = x0 + 0.56 * z, end = bx + body.w + 0.06 * z;
    items.push(line([['M', x0 + 0.02 * z, ym], ['L', x0 + 0.13 * z, ym - 0.05 * z], ['L', x0 + 0.28 * z, bot], ['L', x0 + 0.5 * z, top], ['L', end, top]], t));
    items.push(...body.items.map(it => moved(it, bx, 0)));
    const a = Math.max(-top + t / 2, idx ? idx.a - (ym - 0.14 * z - idx.d) : 0);
    return { w: end + 0.06 * z, a, d: bot + t / 2, items };
  }
  function fenced(body, z, bar) {
    const t = rule(z);
    if (!bar && body.a <= 0.8 * z && body.d <= 0.3 * z) return row([tb('(', z), body, tb(')', z)]);
    const top = -(body.a + 0.08 * z), bot = body.d + 0.08 * z, mid = (top + bot) / 2, w = bar ? 0.14 * z : 0.3 * z;
    const left = bar ? line([['M', w / 2, top], ['L', w / 2, bot]], t) : line([['M', 0.85 * w, top], ['Q', -0.35 * w, mid, 0.85 * w, bot]], t);
    const right = bar ? left : line([['M', 0.15 * w, top], ['Q', 1.35 * w, mid, 0.15 * w, bot]], t);
    const side = it => ({ w, a: -top + t / 2, d: bot + t / 2, items: [it] });
    return row([side(left), bar ? 0.04 * z : 0, body, bar ? 0.04 * z : 0, side(right)]);
  }
  function overline(body, z) {
    const t = rule(z), y = -(body.a + 0.1 * z + t);
    return { w: body.w, a: -y, d: body.d, items: [...body.items, { k: 'r', x: 0, y, w: body.w, h: t }] };
  }
  function layout(expr, S) {
    const size = lvl => (lvl === 0 ? S : Math.max(MIN_PT, S * (lvl === 1 ? 0.7 : 0.5)));   // two script sizes, as TeX has
    const up = lvl => Math.min(2, lvl + 1);
    function sym(name, lvl) {
      const z = size(lvl), s = symbol(name), base = tb(s.base.str, z, s.base.italic);
      return { base, sub: s.sub ? tb(s.sub.str, size(up(lvl)), s.sub.italic) : null };
    }
    function go(n, lvl) {
      const z = size(lvl), flat = lvl > 0;
      const w = (p, side) => { const c = p[side], b = go(c, lvl); return wrap(p, side, c, flat) ? fenced(b, z) : b; };
      switch (n.t) {
        case 'num': return tb(n.v, z);
        case 'col': { const s = sym(n.name, lvl); return s.sub ? scripts(s.base, null, s.sub, z) : s.base; }
        case 'op': {
          if (n.op === '/') return flat ? row([w(n, 'a'), tb('/', z), w(n, 'b')]) : fraction(go(n.a, 0), go(n.b, 0), z);
          if (n.op === '*' && joined(n)) return row([w(n, 'a'), letter(n.b) || isAdd(n.b) ? 0.03 * z : 0.12 * z, w(n, 'b')]);
          const g = (n.op === '*' ? 0.18 : 0.24) * (flat ? 0.4 : 1) * z;
          return row([w(n, 'a'), g, tb({ '+': '+', '-': '−', '*': '×' }[n.op], z), g, w(n, 'b')]);
        }
        case 'neg': return row([tb('−', z), 0.03 * z, w(n, 'a')]);
        case 'pow': {
          const e = go(n.b, up(lvl));
          if (n.a.t === 'col') { const s = sym(n.a.name, lvl); return scripts(s.base, e, s.sub, z); }
          return scripts(w(n, 'a'), e, null, z);
        }
        case 'root': return radical(go(n.a, lvl), n.n ? go(n.n, 2) : null, z);
        default: {
          const a = n.args.map(x => go(x, lvl));
          if (n.name === 'mean') return overline(a[0], z);
          if (n.name === 'abs') return fenced(a[0], z, true);
          if (n.name === 'sum') { const sg = shift(tb('Σ', 1.5 * z), 0, 0.18 * z); return row([sg, 0.12 * z, wrap(n, 'a', n.args[0], flat) ? fenced(a[0], z) : a[0]]); }
          if (n.name === 'exp' && !flat && !hasTall(n.args[0])) return scripts(tb('e', z), go(n.args[0], up(lvl)), null, z);
          let head = tb(n.name, z);
          if (n.name === 'log' && a[1]) head = scripts(head, null, go(n.args[1], up(lvl)), z);
          const list = [];
          (n.name === 'log' ? a.slice(0, 1) : a).forEach((b, k) => { if (k) list.push(tb(',', z), 0.2 * z); list.push(b); });
          return row([head, 0.02 * z, fenced(row(list), z)]);
        }
      }
    }
    return go(expr, 0);
  }
  function unitsBox(u, z) {
    const parts = [tb('(', z)];
    for (const p of u.split(/(\^[-−]?\d+)/)) {
      if (!p) continue;
      if (/^\^[-−]?\d+$/.test(p)) { const last = parts.pop(); parts.push(scripts(last, tb(p.slice(1).replace('-', '−'), Math.max(MIN_PT, z * 0.7)), null, z)); }
      else parts.push(tb(p.replace(/\*/g, '·').replace(/-/g, '−'), z));
    }
    parts.push(tb(')', z));
    return row(parts);
  }

  /* ---------- the figure ---------- */
  function equation(input, styleIn) {
    try {
      if (!F.fontMetrics || !F.svg || !F.text) throw stop('failed');
      const st = isObj(styleIn) ? styleIn : {}, preset = F.make && F.make.preset;
      const base = Number.isFinite(st.size) ? st.size : preset && preset.font && Number.isFinite(preset.font.default) ? preset.font.default : 8;
      const S = Math.min(72, Math.max(MIN_PT, base)), colour = typeof st.colour === 'string' && /^#[0-9a-fA-F]{6}$/.test(st.colour) ? st.colour.toLowerCase() : '#000000';
      const d = describe(input), parts = [];
      if (d.name) {
        const s = symbol(d.name), b = tb(s.base.str, S, s.base.italic);
        parts.push(s.sub ? scripts(b, null, tb(s.sub.str, Math.max(MIN_PT, S * 0.7), s.sub.italic), S) : b);
        if (d.units) parts.push(0.25 * S, unitsBox(d.units, S));
        parts.push(0.3 * S, tb('=', S), 0.3 * S);
      }
      parts.push(layout(d.expr, S));
      const box = row(parts), pad = 0.35 * S, W = box.w + 2 * pad, H = box.a + box.d + 2 * pad, y0 = pad + box.a, N = F.svg.num, A = F.svg.attrs;
      let body = ''; const boxes = [];
      for (const it of box.items) {
        if (it.k === 't') {
          body += `<text${A({ x: N(it.x + pad), y: N(it.y + y0), 'font-size': N(it.z), 'font-style': it.i ? 'italic' : null })}>${F.svg.esc(it.s)}</text>`;
          boxes.push({ kind: 'text', str: it.s, size: it.z, italic: it.i, x: it.x + pad, y: it.y + y0 - it.a, w: it.w, h: it.a + it.d, baseline: it.y + y0 });
        } else if (it.k === 'r') {
          body += `<rect${A({ x: N(it.x + pad), y: N(it.y + y0), width: N(it.w), height: N(it.h) })}/>`;
          boxes.push({ kind: 'rule', x: it.x + pad, y: it.y + y0, w: it.w, h: it.h });
        } else {
          const pts = it.c.map(c => [c[0], ...c.slice(1).map((v, j) => v + (j % 2 ? y0 : pad))]);
          body += `<path${A({ d: pts.map(c => c[0] + c.slice(1).map(N).join(' ')).join(''), fill: 'none', stroke: colour, 'stroke-width': N(it.sw), 'stroke-linejoin': 'miter' })}/>`;
          const xs = [], ys = []; for (const c of pts) for (let j = 1; j < c.length; j += 2) { xs.push(c[j]); ys.push(c[j + 1]); }
          boxes.push({ kind: 'line', x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
        }
      }
      const text = (d.name ? d.name + (d.units ? ' (' + d.units + ')' : '') + ' = ' : '') + toText(d.expr);
      const latex = (d.name ? texName(d.name) + (d.units ? '\\ (' + texUnits(d.units) + ')' : '') + ' = ' : '') + toTex(d.expr, false);
      const mm = F.units.ptToMm, r2 = v => Math.round(v * 100) / 100, w = r2(mm(W)), h = r2(mm(H));
      const font = preset && preset.font && (typeof preset.font === 'string' ? preset.font : preset.font.family);
      const svg = F.svg.doc(w, h, `<g${A({ 'data-el': 'equation', fill: colour })}>${body}</g>`, { title: d.name || '', desc: text, font, background: '#ffffff' });
      return { ok: true, svg, w, h, latex, text, baseline: y0, size: S, boxes, tree: d };
    } catch (e) {
      const known = e && e.plain === true;
      return { ok: false, reason: known ? e.code : 'failed', message: known ? e.message : say('failed'), svg: '', w: 0, h: 0, latex: '', text: '' };
    }
  }

  F.equation = equation;
  F.equation.read = line => { try { return Object.assign({ ok: true }, describe(line)); } catch (e) { return { ok: false, reason: e && e.plain ? e.code : 'failed', message: e && e.plain ? e.message : say('failed') }; } };
  F.equation.WORDS = WORDS;
  F.equation.FUNCTIONS = Object.keys(FUNCS).concat(Object.keys(SHORT));
  F.equation.LIMIT = LIMIT;
  F.equation.MIN_PT = MIN_PT;
})(typeof globalThis !== 'undefined' ? globalThis : this);
