// Records what a test compares while the unchanged test runs: node --import tools/test-reports/capture.mjs <file>.
// Each comparison helper of a test file (a small function whose body uses Math.abs) is wrapped as the file is loaded, on
// the same line, so line numbers stay true; nothing is written to the test file. Every call is noted with its arguments,
// where it was called from and whether it passed. JSON files the test reads are noted too. On exit the notes go to the
// file named by TALLY_EVIDENCE_OUT. Used only by tools/make-test-reports.mjs.
import { registerHooks, syncBuiltinESMExports, createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { findHelpers, findInlineDiffs, findJudgedCalls, instrument } from './instrument.mjs';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const OUT = process.env.TALLY_EVIDENCE_OUT;
const PER_LINE = Number(process.env.TALLY_EVIDENCE_PER_LINE || 400);
const state = { records: [], jsonRead: [], wrapped: [], skipped: [], perLine: new Map(), dropped: 0, depth: 0, innerSeen: [] };

const LEAVES = 600;
function summarise(v) {
  let left = LEAVES;
  const walk = (x, depth) => {
    if (typeof x === 'number') { left--; return Number.isFinite(x) ? x : String(x); }
    if (typeof x === 'string') return x.length > 160 ? x.slice(0, 160) : x;
    if (typeof x === 'boolean' || x === null) return x;
    if (x === undefined || typeof x === 'function' || typeof x === 'symbol' || typeof x === 'bigint') return undefined;
    if (depth > 6 || left <= 0) return '[cut]';
    if (ArrayBuffer.isView(x)) x = Array.from(x);
    if (Array.isArray(x)) { const out = []; for (const e of x) { if (left <= 0) { out.push('[cut]'); break; } const s = walk(e, depth + 1); out.push(s === undefined ? null : s); } return out; }
    if (x instanceof Map) x = Object.fromEntries(x);
    if (typeof x === 'object') { const out = {}; for (const k of Object.keys(x)) { if (left <= 0) { out['[cut]'] = true; break; } const s = walk(x[k], depth + 1); if (s !== undefined) out[k] = s; } return out; }
    return undefined;
  };
  try { return walk(v, 0); } catch { return '[unreadable]'; }
}

const SELF = fileURLToPath(import.meta.url);
function callSite(skip) {
  const lines = String(new Error().stack).split('\n').slice(1);
  let seen = 0;
  for (const l of lines) {
    const m = /\(?((?:file:\/\/)?[^()\s]+?):(\d+):\d+\)?$/.exec(l.trim());
    if (!m) continue;
    const file = m[1].startsWith('file://') ? fileURLToPath(m[1]) : m[1];
    if (file === SELF || file.startsWith('node:')) continue;
    if (seen++ < skip) continue;
    return { file, line: Number(m[2]) };
  }
  return { file: '', line: 0 };
}

function note(name, params, args, skip, run, def) {
  const at = callSite(skip), key = at.file + ':' + at.line + ':' + name;
  const count = (state.perLine.get(key) || 0) + 1; state.perLine.set(key, count);
  const keep = count <= PER_LINE;
  if (!keep) state.dropped++;
  const rec = keep ? { helper: name, def, params, args: args.map(summarise), file: at.file, line: at.line, ok: true } : null;
  const nested = state.depth > 0;
  state.depth++; state.innerSeen.push(false);
  try {
    const out = run();
    if (rec) { if (out === false) rec.saidFalse = true; if (typeof out === 'number') { rec.returned = Number.isFinite(out) ? out : String(out); rec.noVerdict = true; } else if (out !== undefined && out !== true && out !== false && (typeof out !== 'object' || out === null || typeof out.then !== 'function')) rec.noVerdict = true; /* a list of misses or the like: the caller judges */ }
    return out;
  } catch (e) { if (rec) { rec.ok = false; rec.error = String(e && e.message).slice(0, 300); } throw e; } finally {
    state.depth--; const inner = state.innerSeen.pop();
    // a helper called inside another helper: when it gives a verdict itself the outer call is only a wrapper; when it
    // only returns a difference the outer call is the one that judges
    if (nested) { if (rec && rec.noVerdict) rec.nestedNoVerdict = true; else state.innerSeen[state.innerSeen.length - 1] = true; }
    if (rec) { if (inner) rec.outer = true; state.records.push(rec); state.last = rec; } else state.last = null;
  }
}

globalThis.__tallyEvidence = {
  // an arrow or function expression: the wrapper is the callee itself
  wrap: (name, params, fn, def) => function (...args) { return note(name, params, args, 0, () => fn.apply(this, args), def); },
  // Math.abs(a - b) written straight into a test: the pair is noted, the test itself judges it
  diff: (a, b) => {
    if (typeof a === 'number' && typeof b === 'number') {
      const at = callSite(0), key = at.file + ':' + at.line + ':abs', count = (state.perLine.get(key) || 0) + 1;
      state.perLine.set(key, count);
      if (count <= PER_LINE) state.records.push({ helper: 'Math.abs', params: [{ name: 'got' }, { name: 'want' }], args: [summarise(a), summarise(b)], file: at.file, line: at.line, ok: true, noVerdict: true }); else state.dropped++;
    }
    return Math.abs(a - b);
  },
  // the value a returning helper gave, compared with a limit at the place of the call
  judge: (value, limit, strict) => {
    const answer = strict ? value < limit : value <= limit, same = Number.isFinite(value) ? value : String(value);
    // the call it judges: the last one, or (when the value was first kept in a name) one of the few before it
    const rec = state.last && state.last.returned === same ? state.last : state.records.slice(-6).reverse().find(r => r.noVerdict && r.limit === undefined && r.returned === same);
    if (rec && rec.noVerdict && rec.returned === same) { if (typeof limit === 'number' && limit >= 0 && Number.isFinite(limit)) { rec.limit = limit; if (!answer) rec.saidFalse = true; } }
    return answer;
  },
  differs: value => { const rec = state.last; if (rec && rec.noVerdict && rec.returned === (Number.isFinite(value) ? value : String(value))) rec.mustDiffer = true; return value; },
  // Math.abs(a - b) < limit written straight into a test: the pair, the limit and the answer are noted
  cmp: (a, b, limit, strict) => {
    const d = Math.abs(a - b), answer = strict ? d < limit : d <= limit;
    if (typeof a === 'number' && typeof b === 'number') {
      const at = callSite(0), key = at.file + ':' + at.line + ':cmp', count = (state.perLine.get(key) || 0) + 1;
      state.perLine.set(key, count);
      if (count <= PER_LINE) { const rec = { helper: 'Math.abs', params: [{ name: 'got' }, { name: 'want' }], args: [summarise(a), summarise(b)], file: at.file, line: at.line, ok: true }; if (typeof limit === 'number' && limit >= 0 && Number.isFinite(limit)) rec.limit = limit; if (!answer) rec.saidFalse = true; state.records.push(rec); } else state.dropped++;
    }
    return answer;
  },
  // a function declaration: called from inside the declared function, one more frame to step over
  call: (name, params, fn, self, args, def) => note(name, params, Array.from(args), 1, () => fn.apply(self, args), def),
};

// JSON files the test reads (readFileSync is how every engine test reads its reference file)
const realRead = fs.readFileSync;
fs.readFileSync = function (path, ...rest) {
  try { const p = path instanceof URL ? fileURLToPath(path) : String(path); if (p.endsWith('.json') && !state.jsonRead.includes(p)) state.jsonRead.push(p); } catch { /* not a path */ }
  return realRead.call(this, path, ...rest);
};
syncBuiltinESMExports();

// the numbers a test file names at its top level (const TOL = 1e-9, REL = 1e-10): a helper may use them as its tolerance
function numberConsts(source) {
  const out = {};
  for (const m of source.matchAll(/^(?:export\s+)?const\s+([^;\n]+);/gm)) for (const d of m[1].split(',')) { const x = /^\s*([A-Za-z_$][\w$]*)\s*=\s*(\d*\.?\d+(?:e[-+]?\d+)?)\s*$/i.exec(d); if (x) out[x[1]] = Number(x[2]); }
  return out;
}
const mine = url => url.startsWith('file:') && !url.includes('/node_modules/') && /\.(mjs|cjs|js)$/.test(url) && (/\/(test|tests)\//.test(url) || /\.test\.\w+$/.test(url));
registerHooks({
  load(url, context, nextLoad) {
    const result = nextLoad(url, context);
    if (!mine(url) || (result.format !== 'module' && result.format !== 'commonjs')) return result;
    try {
      const source = typeof result.source === 'string' ? result.source : result.source ? Buffer.from(result.source).toString('utf8') : String(realRead(fileURLToPath(url), 'utf8'));
      const helpers = findHelpers(source), inline = findInlineDiffs(source, helpers), diffs = [...inline, ...findJudgedCalls(source, helpers, inline)];
      if (!helpers.length && !diffs.length) return result;
      const out = instrument(source, helpers, diffs, state.wrapped.length);
      state.wrapped.push({ file: fileURLToPath(url), helpers: [...helpers.map(h => h.name), ...(diffs.length ? ['Math.abs(a - b)'] : [])], defs: helpers.map(h => ({ name: h.name, params: h.params, body: h.body })), consts: numberConsts(source) });
      return { ...result, source: out };
    } catch (e) { state.skipped.push({ file: url, why: String(e && e.message) }); return result; }
  },
});

process.on('exit', code => {
  if (!OUT) return;
  try { fs.writeFileSync(OUT, JSON.stringify({ exitCode: code, jsonRead: state.jsonRead, wrapped: state.wrapped, skipped: state.skipped, dropped: state.dropped, records: state.records })); } catch { /* the run result still stands */ }
});
