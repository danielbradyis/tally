// Finds the comparison helpers of a test file and wraps them in place (same line, so line numbers do not move).
// A helper is a named function with two or more plain parameters whose body uses Math.abs: near(got, want, tol, what),
// close(a, b), misses(out, expect, tol) and the like. No parser is installed, so a small scanner steps over strings,
// templates, comments and regular expressions and matches brackets. A shape it cannot read is left alone.

const IDENT = '[A-Za-z_$][\\w$]*';

// index just past the string, template, comment or regular expression that starts at i, or i if none starts there
function skipToken(src, i, prevSignificant) {
  const c = src[i], d = src[i + 1];
  if (c === '/' && d === '/') { const e = src.indexOf('\n', i); return e < 0 ? src.length : e; }
  if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); return e < 0 ? src.length : e + 2; }
  if (c === '"' || c === "'") { let j = i + 1; while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; if (src[j] === '\n') break; j++; } return j + 1; }
  if (c === '`') {
    let j = i + 1;
    while (j < src.length && src[j] !== '`') {
      if (src[j] === '\\') { j += 2; continue; }
      if (src[j] === '$' && src[j + 1] === '{') { j = matchClose(src, j + 1) + 1; continue; }
      j++;
    }
    return j + 1;
  }
  if (c === '/') {
    // a regular expression only where a value may start
    if (prevSignificant === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prevSignificant) || /(?:^|[^\w$.])(?:return|typeof|case|in|of|void|delete|do|else)$/.test(prevSignificant.length > 1 ? prevSignificant : '')) {
      let j = i + 1, inClass = false;
      while (j < src.length && src[j] !== '\n') { if (src[j] === '\\') { j += 2; continue; } if (src[j] === '[') inClass = true; else if (src[j] === ']') inClass = false; else if (src[j] === '/' && !inClass) break; j++; }
      if (src[j] === '/') { j++; while (/[a-z]/.test(src[j] || '')) j++; return j; }
    }
  }
  return i;
}

// index of the bracket that closes the one at i
export function matchClose(src, i) {
  const open = src[i], close = { '(': ')', '[': ']', '{': '}' }[open];
  let depth = 0, prev = '';
  for (let j = i; j < src.length;) {
    const s = skipToken(src, j, prev);
    if (s !== j) { j = s; prev = 'x'; continue; }
    const c = src[j];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { depth--; if (depth === 0) { if (c !== close) throw new Error('brackets do not match'); return j; } }
    if (!/\s/.test(c)) prev = /[\w$]/.test(c) ? wordBefore(src, j) : c;
    j++;
  }
  throw new Error('no closing bracket');
}
const wordBefore = (src, j) => { let k = j; while (k >= 0 && /[\w$.]/.test(src[k])) k--; return src.slice(k + 1, j + 1); };

// end (exclusive) of the expression that starts at i: stops at a top-level , or ; or at a closing bracket of the outside
function exprEnd(src, i) {
  let depth = 0, prev = '';
  for (let j = i; j < src.length;) {
    const s = skipToken(src, j, prev);
    if (s !== j) { j = s; prev = 'x'; continue; }
    const c = src[j];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { if (depth === 0) return j; depth--; }
    else if (depth === 0 && (c === ',' || c === ';')) return j;
    else if (depth === 0 && c === '\n') {
      const rest = src.slice(j + 1).trimStart();
      const continues = /^[.?:&|+\-*/%<>=,)\]]/.test(rest) && !rest.startsWith('//') && !rest.startsWith('/*');
      const open = /[=(,:?&|+\-*/%<>!]$/.test(src.slice(i, j).trimEnd()) || src.slice(i, j).trimEnd().endsWith('=>');
      if (!continues && !open) return j;
    }
    if (!/\s/.test(c)) prev = /[\w$]/.test(c) ? wordBefore(src, j) : c;
    j++;
  }
  return src.length;
}

// "got, want, rel = 1e-9, what = ''" -> [{ name, default }]; null when a parameter is not a plain name
export function readParams(text) {
  const t = text.trim();
  if (!t) return [];
  // split at top-level commas: a parameter may be a pattern such as { rtol = 1e-9, atol = 1e-12 } = {}
  const parts = []; let depth = 0, from = 0;
  for (let i = 0; i < t.length; i++) { const c = t[i]; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; else if (c === ',' && depth === 0) { parts.push(t.slice(from, i)); from = i + 1; } }
  parts.push(t.slice(from));
  const out = [];
  let plain = 0;
  for (const [i, part] of parts.entries()) {
    const m = new RegExp(`^\\s*(${IDENT})\\s*(?:=\\s*(.+?))?\\s*$`).exec(part);
    if (!m) {
      if (/^\s*\.\.\./.test(part)) return null;
      const fields = {};   // { rtol = 1e-9, atol = 1e-12 } = {}  ->  the names inside and their number defaults
      const inner = /^\s*\{([^{}]*)\}/.exec(part);
      if (inner) for (const f of inner[1].split(',')) { const fm = new RegExp(`^\\s*(${IDENT})\\s*(?:=\\s*(.+?))?\\s*$`).exec(f); if (fm) { const n = Number(fm[2]); fields[fm[1]] = fm[2] !== undefined && Number.isFinite(n) ? n : undefined; } }
      out.push({ name: `tol`, pattern: true, at: i, fields }); continue;
    }
    plain++;
    const p = { name: m[1] };
    if (m[2] !== undefined) { const n = Number(m[2]); if (m[2].trim() !== '' && Number.isFinite(n)) p.default = n; else p.defaultText = m[2].trim().slice(0, 40); }
    out.push(p);
  }
  return plain >= 2 || out.length < 2 ? out : null;
}

// positions that lie inside a string, template text or comment are not code
function codeMask(src) {
  const mask = new Uint8Array(src.length).fill(1);
  let prev = '';
  for (let j = 0; j < src.length;) {
    const s = skipToken(src, j, prev);
    if (s !== j) { mask.fill(0, j, Math.min(s, src.length)); j = s; prev = 'x'; continue; }
    const c = src[j];
    if (!/\s/.test(c)) prev = /[\w$]/.test(c) ? wordBefore(src, j) : c;
    j++;
  }
  return mask;
}

export function findHelpers(src) {
  const found = [];
  let mask;
  try { mask = codeMask(src); } catch { return found; }
  const arrow = new RegExp(`(?:\\b(?:const|let|var)\\s+|,\\s*)(${IDENT})\\s*=\\s*\\(([^()]*)\\)\\s*=>\\s*`, 'g');
  const decl = new RegExp(`\\bfunction\\s+(${IDENT})\\s*\\(([^()]*)\\)\\s*\\{`, 'g');
  for (let m; (m = arrow.exec(src));) {
    if (!mask[m.index + m[0].indexOf(m[1])]) continue;
    const params = readParams(m[2]);
    if (!params || params.length < 2) continue;
    const eq = m.index + m[0].indexOf('=', m[0].indexOf(m[1]) + m[1].length), start = eq + 1 + (/^\s*/.exec(src.slice(eq + 1))[0].length), bodyStart = m.index + m[0].length;
    let end;
    try { end = src[bodyStart] === '{' ? matchClose(src, bodyStart) + 1 : exprEnd(src, bodyStart); } catch { continue; }
    const body = src.slice(bodyStart, end);
    if (!body.includes('Math.abs')) continue;
    found.push({ kind: 'arrow', name: m[1], params, start, end, body: body.slice(0, 1500) });
  }
  for (let m; (m = decl.exec(src));) {
    if (!mask[m.index]) continue;
    if (/\b(?:async|\*)\s*$/.test(src.slice(Math.max(0, m.index - 8), m.index))) continue;
    const params = readParams(m[2]);
    if (!params || params.length < 2) continue;
    const open = m.index + m[0].length - 1;
    let close;
    try { close = matchClose(src, open); } catch { continue; }
    if (!src.slice(open, close).includes('Math.abs')) continue;
    const paren = m.index + m[0].indexOf('(');
    found.push({ kind: 'decl', name: m[1], params, start: paren, end: close + 1, paramText: m[2], open, close, body: src.slice(open, close + 1).slice(0, 1500) });
  }
  // helpers inside helpers are left to the outer one's own body: keep every range, inner ones first so offsets hold
  return found.sort((a, b) => a.start - b.start).filter((h, i, all) => !all.some((o, j) => j !== i && o.start < h.start && h.end <= o.end));
}

// Math.abs(A - B) written straight into a test (outside the helpers): A and B are noted as a pair. Only the plain
// shape is taken: one top-level minus between two expressions.
export function findInlineDiffs(src, helpers = []) {
  const found = [];
  let mask;
  try { mask = codeMask(src); } catch { return found; }
  const inHelper = i => helpers.some(h => i >= h.start && i < h.end);
  for (const m of src.matchAll(/\bMath\.abs\(/g)) {
    const open = m.index + m[0].length - 1;
    if (!mask[m.index] || inHelper(m.index)) continue;
    let close;
    try { close = matchClose(src, open); } catch { continue; }
    const inner = src.slice(open + 1, close);
    if (inner.includes('\n') || /Math\.abs\(/.test(inner)) continue;
    let depth = 0, cut = -1, plain = true, prev = '';
    for (let j = 0; j < inner.length;) {
      const sk = skipToken(inner, j, prev);
      if (sk !== j) { j = sk; prev = 'x'; continue; }
      const c = inner[j];
      if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
      else if (depth === 0 && (c === '-' || c === '+') && /[\w$)\]]/.test(prev.slice(-1)) && inner[j + 1] !== c && inner[j - 1] !== c && !/[eE]$/.test(prev.replace(/^.*?(\d[\d.]*[eE])$/, '$1')) ) { if (c === '+' || cut >= 0) { plain = false; break; } cut = j; }
      else if (depth === 0 && (c === '?' || c === ',' || (c === '=' && inner[j + 1] === '>'))) { plain = false; break; }
      if (!/\s/.test(c)) prev = /[\w$]/.test(c) ? wordBefore(inner, j) : c;
      j++;
    }
    if (!plain || cut < 0) continue;
    const a = inner.slice(0, cut).trim(), b = inner.slice(cut + 1).trim();
    if (!a || !b) continue;
    // what follows decides the kind: "< limit" or "<= limit" is a judged comparison, "> limit" a "must differ" check
    // that is left alone, anything else a bare difference
    const after = src.slice(close + 1), op = /^\s*(<=|<|>=|>)(?!=)/.exec(after);
    if (op && op[1][0] === '>') continue;
    if (op) {
      const from = close + 1 + op[0].length;
      let j = from, depth2 = 0, prev2 = '';
      for (; j < src.length;) {
        const sk = skipToken(src, j, prev2);
        if (sk !== j) { j = sk; prev2 = 'x'; continue; }
        const ch = src[j];
        if ('([{'.includes(ch)) depth2++; else if (')]}'.includes(ch)) { if (depth2 === 0) break; depth2--; }
        else if (depth2 === 0 && (ch === ',' || ch === ';' || ch === '?' || ch === '\n' || (ch === '&' && src[j + 1] === '&') || (ch === '|' && src[j + 1] === '|'))) break;
        if (!/\s/.test(ch)) prev2 = /[\w$]/.test(ch) ? wordBefore(src, j) : ch;
        j++;
      }
      const limit = src.slice(from, j).trim();
      if (limit && !/[<>=]/.test(limit.replace(/=>/g, ''))) { found.push({ kind: 'cmp', start: m.index, end: j, a, b, limit, strict: op[1] === '<' }); continue; }
    }
    found.push({ kind: 'diff', start: m.index, end: close + 1, a, b });
  }
  return found.filter((d, i, all) => !all.some((o, j) => j !== i && o.start < d.start && d.end <= o.end));
}

// Calls of a helper that only returns the difference or the ratio (its body has no comparison), followed by a
// comparison: "< limit" is judged there, "> limit" is a "must differ" check. Calls inside another helper are left alone.
export function findJudgedCalls(src, helpers, taken = []) {
  const found = [], returning = helpers.filter(h => h.kind === 'arrow' && h.body && !h.body.trimStart().startsWith('{') && !/[<>]|assert/.test(h.body.replace(/=>/g, '')));
  // a returning helper brought in from another test file (import { maxDiff } from './common.mjs') is judged here too
  for (const m of src.matchAll(/^import\s*\{([^}]*)\}\s*from\s*['"]\.[^'"]*['"]/gm)) for (const n of m[1].split(',')) { const name = n.trim().split(/\s+as\s+/).pop(); if (/^(maxDiff|relDiff|rel|relErr|diff|maxAbsDiff|maxRel)$/.test(name) && !returning.some(h => h.name === name)) returning.push({ name, start: -1, end: -1 }); }
  if (!returning.length) return found;
  let mask;
  try { mask = codeMask(src); } catch { return found; }
  const inside = i => [...helpers, ...taken].some(h => i >= h.start && i < h.end);
  for (const h of returning) {
    for (const m of src.matchAll(new RegExp(`(?<![\\w$.])${h.name.replace(/\$/g, '\\$')}\\(`, 'g'))) {
      if (!mask[m.index] || inside(m.index)) continue;
      let close;
      try { close = matchClose(src, m.index + m[0].length - 1); } catch { continue; }
      if (src.slice(m.index, close).includes('\n')) continue;
      const op = /^\s*(<=|<|>=|>)(?!=)/.exec(src.slice(close + 1));
      if (!op) {
        // const d = helper(...); ... assert.ok(d <= limit): the comparison a little further on is the judgement
        const named = /([A-Za-z_$][\w$]*)\s*=\s*$/.exec(src.slice(Math.max(0, m.index - 60), m.index));
        if (!named) continue;
        const later = new RegExp(`(?<![\\w$.])${named[1].replace(/\$/g, '\\$')}\\s*(<=|<)(?!=)`, 'g'); later.lastIndex = close + 1;
        const hit = later.exec(src);
        if (!hit || hit.index - close > 500 || !mask[hit.index] || inside(hit.index)) continue;
        const from2 = hit.index + hit[0].length;
        let j2 = from2, depth2 = 0, prev2 = '';
        for (; j2 < src.length;) {
          const sk = skipToken(src, j2, prev2);
          if (sk !== j2) { j2 = sk; prev2 = 'x'; continue; }
          const ch = src[j2];
          if ('([{'.includes(ch)) depth2++; else if (')]}'.includes(ch)) { if (depth2 === 0) break; depth2--; }
          else if (depth2 === 0 && (ch === ',' || ch === ';' || ch === '?' || ch === '\n' || (ch === '&' && src[j2 + 1] === '&') || (ch === '|' && src[j2 + 1] === '|'))) break;
          if (!/\s/.test(ch)) prev2 = /[\w$]/.test(ch) ? wordBefore(src, j2) : ch;
          j2++;
        }
        const limit2 = src.slice(from2, j2).trim();
        if (limit2 && !/[<>=]/.test(limit2.replace(/=>/g, ''))) found.push({ kind: 'judge', start: hit.index, end: j2, call: named[1], limit: limit2, strict: hit[1] === '<' });
        continue;
      }
      if (op[1][0] === '>') { found.push({ kind: 'differs', start: m.index, end: close + 1 }); continue; }
      const from = close + 1 + op[0].length;
      let j = from, depth = 0, prev = '';
      for (; j < src.length;) {
        const sk = skipToken(src, j, prev);
        if (sk !== j) { j = sk; prev = 'x'; continue; }
        const ch = src[j];
        if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) { if (depth === 0) break; depth--; }
        else if (depth === 0 && (ch === ',' || ch === ';' || ch === '?' || ch === '\n' || (ch === '&' && src[j + 1] === '&') || (ch === '|' && src[j + 1] === '|'))) break;
        if (!/\s/.test(ch)) prev = /[\w$]/.test(ch) ? wordBefore(src, j) : ch;
        j++;
      }
      const limit = src.slice(from, j).trim();
      if (limit && !/[<>=]/.test(limit.replace(/=>/g, ''))) found.push({ kind: 'judge', start: m.index, end: j, call: src.slice(m.index, close + 1), limit, strict: op[1] === '<' });
    }
  }
  return found.filter((d, i, all) => !all.some((o, k) => k !== i && o.start <= d.start && d.end <= o.end && (o.start < d.start || d.end < o.end)));
}

export function instrument(src, helpers, diffs = [], fileIndex = 0) {
  let out = src;
  for (const h of [...helpers, ...diffs].sort((a, b) => b.start - a.start)) {
    if (h.kind === 'diff') { out = out.slice(0, h.start) + `globalThis.__tallyEvidence.diff((${h.a}), (${h.b}))` + out.slice(h.end); continue; }
    if (h.kind === 'judge') { out = out.slice(0, h.start) + `globalThis.__tallyEvidence.judge(${h.call}, (${h.limit}), ${h.strict}) ` + out.slice(h.end); continue; }
    if (h.kind === 'differs') { out = out.slice(0, h.start) + `globalThis.__tallyEvidence.differs(${out.slice(h.start, h.end)})` + out.slice(h.end); continue; }
    if (h.kind === 'cmp') { out = out.slice(0, h.start) + `globalThis.__tallyEvidence.cmp((${h.a}), (${h.b}), (${h.limit}), ${h.strict}) ` + out.slice(h.end); continue; }
    const params = JSON.stringify(h.params), name = JSON.stringify(h.name), def = JSON.stringify(`${fileIndex}:${helpers.indexOf(h)}`);
    if (h.kind === 'arrow') {
      out = out.slice(0, h.start) + `globalThis.__tallyEvidence.wrap(${name}, ${params}, ` + out.slice(h.start, h.end) + `, ${def})` + out.slice(h.end);
    } else {
      const body = out.slice(h.open, h.close + 1);
      out = out.slice(0, h.start) + `() { return globalThis.__tallyEvidence.call(${name}, ${params}, function (${h.paramText}) ${body}, this, arguments, ${def}); }` + out.slice(h.end);
    }
  }
  return out;
}
