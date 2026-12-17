// Build helper for the session tester: packs the statistics engine's one entry point (tally/engine/results/index.mjs)
// and every module it reaches into one classic script, read from the engine at build time and never copied or edited.
// Adapted from the trial prototype's prototype/engine-pack.mjs (branch claude/tally-prototype-10-result-report), with
// no stubs: the whole results module is packed. The page's content security policy blocks fetch, so the two
// WebAssembly files are inlined as base64 and handed to load({ linalgBytes, distBytes }) (results/README.md, "In a
// browser"); the page needs 'wasm-unsafe-eval' in its script-src.
// The page then has window.TallyEngine.ready, a promise of the object `A` that index.mjs load() returns (A.welch, ...),
// plus window.TallyEngine.META and NOT_BUILT.
// How: each module becomes a function in a small registry; its static imports become lookups in that registry and its
// exports the function's return value. Node-only dynamic imports (node:fs and the like) become rejected promises: the
// engine only reaches them when no bytes are passed. Any import or export form not handled here stops the build.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';

const WASM = { linalg: 'linalg/pkg/tally_linalg.wasm', dist: 'distributions/module/tally_dist.wasm' };

// the names one `const a = ..., b = ...;` statement declares, read from index i: an identifier at the start or after a
// comma at bracket depth 0, up to the `;` or line end at depth 0 that ends it (strings and template literals skipped).
// A `/` (a comment, a regular expression or a division) in a statement with a comma at depth 0 stops the build: this
// reader cannot tell them apart, and a misread would lose a name or invent one.
function declNames(src, i) {
  const out = [], at = i; let depth = 0, want = true, slash = false, comma = false;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') { for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++; continue; }
    if (c === '/') slash = true;
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (depth === 0 && (c === ';' || (c === '\n' && !/[,=(\[{]\s*$/.test(src.slice(0, i)) && !/^\s*[.,?:+\-*/|&=]/.test(src.slice(i + 1, i + 40))))) break;
    else if (depth === 0 && c === ',') { want = true; comma = true; continue; }
    if (want && /\w/.test(c)) { const m = /^\w+/.exec(src.slice(i)); out.push(m[0]); i += m[0].length - 1; want = false; }
    else if (want && !/\s/.test(c)) want = false;
  }
  if (slash && comma) throw new Error('engine-pack: a comment, regular expression or division in a multi-name export: ' + src.slice(at, at + 60).split('\n')[0]);
  return out;
}

export function enginePack(engineDir) {
  const mods = new Map();
  const id = p => relative(engineDir, p).split('\\').join('/');
  function add(file) {
    const key = id(file);
    if (key.startsWith('..')) throw new Error('engine-pack: import outside the engine: ' + key);
    if (mods.has(key)) return key;
    mods.set(key, null);
    let src = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
    const at = spec => add(resolve(dirname(file), spec));
    const names = [];
    src = src.replace(/^import\s*\{([^}]*)\}\s*from\s*'([^']+)';?/gm, (m, list, spec) =>
      `const {${list.replace(/\b(\w+)\s+as\s+(\w+)/g, '$1: $2')}} = __req(${JSON.stringify(at(spec))});`);
    src = src.replace(/^import\s*\*\s*as\s+(\w+)\s+from\s*'([^']+)';?/gm, (m, n, spec) => `const ${n} = __req(${JSON.stringify(at(spec))});`);
    src = src.replace(/^export\s*\{([^}]*)\}\s*from\s*'([^']+)';?/gm, (m, list, spec) => {
      const k = at(spec);
      return list.split(',').map(s => s.trim()).filter(Boolean).map(s => {
        const [a, b] = s.split(/\s+as\s+/); names.push(b || a); return `const ${b || a} = __req(${JSON.stringify(k)}).${a};`;
      }).join(' ');
    });
    src = src.replace(/^export\s*\{([^}]*)\};?/gm, (m, list) => {
      list.split(',').map(s => s.trim()).filter(Boolean).forEach(s => { const [a, b] = s.split(/\s+as\s+/); names.push(b ? `${b}: ${a}` : a); });
      return '';
    });
    // export const A = 1, B = 2; (one statement, several names: generatestreams.mjs, esd.mjs, ...): every name at depth 0
    src = src.replace(/^export\s+(const|let)\s+(?=\w)/gm, (m, kind, at, all) => { names.push(...declNames(all, at + m.length)); return `${kind} `; });
    src = src.replace(/^export\s+((?:async\s+)?function\*?|class)\s+(\w+)/gm, (m, kind, n) => { names.push(n); return `${kind} ${n}`; });
    src = src.replace(/import\('(\.[^']+\.mjs)'\)/g, (m, spec) => `Promise.resolve(__req(${JSON.stringify(at(spec))}))`);
    // a computed import of a part by name, import('./' + n + '.mjs') (index.mjs, 2026-11-19): every module of that
    // folder with that ending that packs is included; one that does not pack is left out and its import rejects at run time
    src = src.replace(/import\('(\.{1,2}\/[^']*)'\s*\+\s*(\w+)\s*\+\s*'(\.mjs)'\)/g, (m, pre, n, suf) => {
      const dir = resolve(dirname(file), pre);
      for (const f of readdirSync(dir).filter(f => f.endsWith(suf)).sort()) {
        const k = id(resolve(dir, f));
        if (mods.has(k)) continue;
        const before = new Set(mods.keys());
        try { add(resolve(dir, f)); } catch (e) { for (const x of mods.keys()) if (!before.has(x)) mods.delete(x); }
      }
      return `__dyn(${JSON.stringify(id(dir) + '/')}, ${n}, ${JSON.stringify(suf)})`;
    });
    src = src.replace(/import\((?:'[^']+'|"[^"]+"|`[^`]+`)\)/g, "Promise.reject(new Error('not in the page'))");
    src = src.replace(/import\.meta\.url/g, "'https://engine.invalid/'");
    if (/^\s*(import|export)\b/m.test(src) || /\bimport\s*\(/.test(src)) throw new Error('engine-pack: an import or export form not handled in ' + key);
    mods.set(key, `__def(${JSON.stringify(key)}, function (__req) {\n${src}\nreturn { ${names.join(', ')} };\n});`);
    return key;
  }
  add(resolve(engineDir, 'results/index.mjs'));
  const b64 = k => readFileSync(resolve(engineDir, WASM[k])).toString('base64');
  return `(function () {
'use strict';
const __mods = {}, __done = {};
function __def(k, f) { __mods[k] = f; }
function __dyn(pre, n, suf) { try { return Promise.resolve(__req(pre + n + suf)); } catch (e) { return Promise.reject(e); } }
function __req(k) { if (k in __done) return __done[k]; if (!__mods[k]) throw new Error('engine-pack: missing ' + k); __done[k] = {}; return (__done[k] = __mods[k](__req)); }
${[...mods.values()].filter(Boolean).join('\n')}
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const L = ${JSON.stringify(b64('linalg'))}, D = ${JSON.stringify(b64('dist'))};
const index = __req('results/index.mjs');
const ready = index.load({ linalgBytes: bytes(L), distBytes: bytes(D) });
ready.then(A => { window.TallyEngineA = A; }, () => {});
window.TallyEngine = { ready, META: index.META, VERSION: index.ENGINE_VERSION, NOT_BUILT: index.NOT_BUILT, ALIASES: index.ALIASES };
})();`;
}
