// Tally nonlinear fitting: a safe expression language for user-defined equations (catalogue row 10.9; statistics batch 22,
// 9 Dec 2026). MIT, Copyright (c) 2026 Daniel Brady. Own tokenizer and recursive-descent parser to a syntax tree; the tree
// is evaluated by closures built here from the fixed node kinds. No text ever reaches eval, new Function, a template, a
// regular expression built from input, or a property lookup on an object (names live in Map).
//
// Language: numbers (12, 0.5, .5, 1e-3), the variable x, the constant pi, named parameters (any other name: a letter
// followed by letters, digits or _), + - * / ^ (power, right to left; -x^2 is -(x^2)), parentheses, and the functions exp,
// log and ln (natural logarithm), log10, sqrt, abs, sin, cos, tan (one argument) and pow, min, max (two). An optional
// leading 'y =' is allowed. Only ASCII letters, digits, spaces, tabs and + - * / ^ ( ) , . = are accepted; any other
// character (other alphabets that look like x, full-width digits, control or invisible characters) is refused.
//
// parseEquation(text) -> { ok: true, params: [names in order of first use], usesX, nodes, ast } or
//   { ok: false, reason, at (character index, when known) }. Reasons: equation_missing, too_long (over 1000 characters),
//   bad_character, bad_number (not finite), bad_name (starts with _, or a reserved word: constructor, prototype, __proto__,
//   toString, valueOf, hasOwnProperty, isPrototypeOf, propertyIsEnumerable, toLocaleString, y), name_too_long (over 40),
//   too_many_tokens (over 500), too_deep (brackets or signs nested over 40 deep), too_many_nodes (over 400),
//   too_many_parameters (over 10), unknown_function, function_needs_brackets, wrong_argument_count, missing_operator,
//   unexpected_token, unexpected_end, unbalanced_brackets, bad_equals, no_parameters.
// compileEquation(parsed) -> f(x, theta, grad): the value at x (NaN when not defined there) with grad (a Float64Array of
//   length params) filled with the exact first derivatives by forward-mode differentiation (the chain rule applied node by
//   node; d/dp a^b uses ln a only when the exponent depends on a parameter).

export const EXPR_LIMITS = Object.freeze({ length: 1000, tokens: 500, depth: 40, nodes: 400, params: 10, name: 40 });
const FUNCS = new Map([['exp', 1], ['log', 1], ['ln', 1], ['log10', 1], ['sqrt', 1], ['abs', 1], ['sin', 1], ['cos', 1], ['tan', 1], ['pow', 2], ['min', 2], ['max', 2]]);
const RESERVED = new Set(['constructor', 'prototype', '__proto__', 'toString', 'valueOf', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable', 'toLocaleString', 'y']);
const isDigit = c => c >= 48 && c <= 57, isLetter = c => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const fail = (reason, at) => ({ ok: false, reason, ...(at !== undefined ? { at } : {}) });

function tokenize(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s.charCodeAt(i);
    if (c === 32 || c === 9) { i++; continue; }
    if (isDigit(c) || (c === 46 && i + 1 < s.length && isDigit(s.charCodeAt(i + 1)))) {
      const st = i;
      while (i < s.length && isDigit(s.charCodeAt(i))) i++;
      if (s[i] === '.') { i++; while (i < s.length && isDigit(s.charCodeAt(i))) i++; }
      if (s[i] === 'e' || s[i] === 'E') {
        let k = i + 1;
        if (s[k] === '+' || s[k] === '-') k++;
        if (k < s.length && isDigit(s.charCodeAt(k))) { i = k; while (i < s.length && isDigit(s.charCodeAt(i))) i++; }
      }
      const v = Number(s.slice(st, i));
      if (!Number.isFinite(v)) return fail('bad_number', st);
      out.push({ k: 'num', v, at: st });
    } else if (isLetter(c) || c === 95) {
      const st = i;
      while (i < s.length && (isLetter(s.charCodeAt(i)) || isDigit(s.charCodeAt(i)) || s.charCodeAt(i) === 95)) i++;
      const name = s.slice(st, i);
      if (name.length > EXPR_LIMITS.name) return fail('name_too_long', st);
      if (name.charCodeAt(0) === 95 || RESERVED.has(name)) return fail('bad_name', st);
      out.push({ k: 'id', v: name, at: st });
    } else if ('+-*/^(),'.includes(s[i])) { out.push({ k: s[i], at: i }); i++; }
    else return fail('bad_character', i);
    if (out.length > EXPR_LIMITS.tokens) return fail('too_many_tokens', i);
  }
  return { ok: true, tokens: out };
}

export function parseEquation(text) {
  if (typeof text !== 'string' || !text.trim()) return fail('equation_missing');
  if (text.length > EXPR_LIMITS.length) return fail('too_long');
  let body = text, offset = 0;
  const eq = text.indexOf('=');
  if (eq >= 0) {
    if (text.indexOf('=', eq + 1) >= 0 || text.slice(0, eq).trim() !== 'y') return fail('bad_equals', eq);
    body = text.slice(eq + 1); offset = eq + 1;
  }
  const T = tokenize(body);
  if (!T.ok) return { ...T, at: T.at + offset };
  const tk = T.tokens, params = new Map();
  let pos = 0, depth = 0, nodes = 0, usesX = false, err = null;
  const peek = () => tk[pos], end = tk.length ? tk[tk.length - 1].at + offset + 1 : offset;
  const node = n => { if (++nodes > EXPR_LIMITS.nodes && !err) err = fail('too_many_nodes'); return n; };
  const enter = () => { if (++depth > EXPR_LIMITS.depth && !err) err = fail('too_deep', peek() ? peek().at + offset : end); return !err; };
  function expr() {
    if (!enter()) return null;
    let a = term();
    while (!err && peek() && (peek().k === '+' || peek().k === '-')) { const op = tk[pos++].k; const b = term(); if (err) break; a = node({ t: op, a, b }); }
    depth--; return a;
  }
  function term() {
    let a = unary();
    while (!err && peek() && (peek().k === '*' || peek().k === '/')) { const op = tk[pos++].k; const b = unary(); if (err) break; a = node({ t: op, a, b }); }
    return a;
  }
  function unary() {
    const t = peek();
    if (t && (t.k === '-' || t.k === '+')) {
      if (!enter()) return null;
      pos++; const a = unary(); depth--;
      return err ? null : t.k === '-' ? node({ t: 'neg', a }) : a;
    }
    return power();
  }
  function power() {
    const a = primary();
    if (!err && peek() && peek().k === '^') {
      pos++;
      if (!enter()) return null;
      const b = unary(); depth--;
      return err ? null : node({ t: '^', a, b });
    }
    return a;
  }
  function primary() {
    const t = tk[pos];
    if (!t) { err = err || fail('unexpected_end', end); return null; }
    pos++;
    let out = null;
    if (t.k === 'num') out = node({ t: 'num', v: t.v });
    else if (t.k === 'id') {
      const nx = peek();
      if (nx && nx.k === '(') {
        if (!FUNCS.has(t.v)) { err = fail('unknown_function', t.at + offset); return null; }
        pos++;
        const args = [];
        if (!(peek() && peek().k === ')')) {
          args.push(expr());
          while (!err && peek() && peek().k === ',') { pos++; args.push(expr()); }
        }
        if (err) return null;
        if (!peek() || peek().k !== ')') { err = fail(peek() ? 'unexpected_token' : 'unbalanced_brackets', peek() ? peek().at + offset : end); return null; }
        pos++;
        if (args.length !== FUNCS.get(t.v)) { err = fail('wrong_argument_count', t.at + offset); return null; }
        out = node({ t: 'fn', f: t.v, args });
      } else if (FUNCS.has(t.v)) { err = fail('function_needs_brackets', t.at + offset); return null; }
      else if (t.v === 'x') { usesX = true; out = node({ t: 'x' }); }
      else if (t.v === 'pi') out = node({ t: 'num', v: Math.PI });
      else {
        if (!params.has(t.v)) { if (params.size >= EXPR_LIMITS.params) { err = fail('too_many_parameters', t.at + offset); return null; } params.set(t.v, params.size); }
        out = node({ t: 'par', i: params.get(t.v) });
      }
    } else if (t.k === '(') {
      const a = expr();
      if (err) return null;
      if (!peek() || peek().k !== ')') { err = fail(peek() ? 'unexpected_token' : 'unbalanced_brackets', peek() ? peek().at + offset : end); return null; }
      pos++; out = a;
    } else { err = fail('unexpected_token', t.at + offset); return null; }
    // a value directly followed by a value or a bracket ('2x', 'a b', '(a)(b)') has no operator between
    const nx = peek();
    if (!err && nx && (nx.k === 'num' || nx.k === 'id' || nx.k === '(')) { err = fail('missing_operator', nx.at + offset); return null; }
    return out;
  }
  const ast = tk.length ? expr() : null;
  if (!tk.length) return fail('equation_missing');
  if (err) return err;
  if (pos < tk.length) return fail(tk[pos].k === ')' ? 'unbalanced_brackets' : 'unexpected_token', tk[pos].at + offset);
  if (!params.size) return fail('no_parameters');
  return { ok: true, params: [...params.keys()], usesX, nodes, ast };
}

// closures from the tree: each returns the value and fills its own gradient buffer (dep: depends on a parameter)
export function compileEquation(parsed) {
  const p = parsed.params.length;
  const build = n => {
    const g = new Float64Array(p);
    switch (n.t) {
      case 'num': { const v = n.v; return { dep: false, g, f: () => v }; }
      case 'x': return { dep: false, g, f: x => x };
      case 'par': { const i = n.i; g[i] = 1; return { dep: true, g, f: (x, th) => th[i] }; }
      case 'neg': { const A = build(n.a); return { dep: A.dep, g, f: (x, th) => { const a = A.f(x, th); if (A.dep) for (let j = 0; j < p; j++) g[j] = -A.g[j]; return -a; } }; }
      case 'fn': if (n.args.length === 1) {
        const A = build(n.args[0]), d = A.dep, name = n.f;
        const one = { exp: [Math.exp, (a, v) => v], log: [Math.log, a => 1 / a], ln: [Math.log, a => 1 / a], log10: [Math.log10, a => 1 / (a * Math.LN10)],
          sqrt: [Math.sqrt, (a, v) => 0.5 / v], abs: [Math.abs, a => (a > 0 ? 1 : a < 0 ? -1 : 0)], sin: [Math.sin, a => Math.cos(a)], cos: [Math.cos, a => -Math.sin(a)],
          tan: [Math.tan, a => { const c = Math.cos(a); return 1 / (c * c); }] }[name];
        const [fv, fd] = one;
        return { dep: d, g, f: (x, th) => { const a = A.f(x, th), v = fv(a); if (d) { const k = fd(a, v); for (let j = 0; j < p; j++) g[j] = k * A.g[j]; } return v; } };
      } else if (n.f === 'pow') return build({ t: '^', a: n.args[0], b: n.args[1] });
      else {
        const A = build(n.args[0]), B = build(n.args[1]), isMin = n.f === 'min';
        return { dep: A.dep || B.dep, g, f: (x, th) => { const a = A.f(x, th), b = B.f(x, th), pickA = isMin ? a <= b : a >= b;
          if (A.dep || B.dep) { const S = pickA ? A.g : B.g; for (let j = 0; j < p; j++) g[j] = S[j]; } return pickA ? a : b; } };
      }
      default: {
        const A = build(n.a), B = build(n.b), da = A.dep, db = B.dep, op = n.t;
        const dep = da || db;
        if (op === '+') return { dep, g, f: (x, th) => { const a = A.f(x, th), b = B.f(x, th); if (dep) for (let j = 0; j < p; j++) g[j] = A.g[j] + B.g[j]; return a + b; } };
        if (op === '-') return { dep, g, f: (x, th) => { const a = A.f(x, th), b = B.f(x, th); if (dep) for (let j = 0; j < p; j++) g[j] = A.g[j] - B.g[j]; return a - b; } };
        if (op === '*') return { dep, g, f: (x, th) => { const a = A.f(x, th), b = B.f(x, th); if (dep) for (let j = 0; j < p; j++) g[j] = A.g[j] * b + a * B.g[j]; return a * b; } };
        if (op === '/') return { dep, g, f: (x, th) => { const a = A.f(x, th), b = B.f(x, th); if (dep) for (let j = 0; j < p; j++) g[j] = (A.g[j] * b - a * B.g[j]) / (b * b); return a / b; } };
        // power
        return { dep, g, f: (x, th) => {
          const a = A.f(x, th), b = B.f(x, th), v = Math.pow(a, b);
          if (dep) {
            const ka = da ? (b === 0 ? 0 : b * Math.pow(a, b - 1)) : 0, kb = db ? (a > 0 ? v * Math.log(a) : a === 0 && b > 0 ? 0 : NaN) : 0;
            for (let j = 0; j < p; j++) g[j] = (da ? ka * A.g[j] : 0) + (db ? kb * B.g[j] : 0);
          }
          return v;
        } };
      }
    }
  };
  const root = build(parsed.ast);
  return (x, th, grad) => { const v = root.f(x, th); if (root.dep) grad.set(root.g); else grad.fill(0); return v; };
}
