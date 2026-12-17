#!/usr/bin/env node
// Statistics status read from the code (job A, 30 Nov 2026): per statistic id, how far it is, so no hand-kept list falls behind.
//   engine: registered at the front door (engine/results/index.mjs, META or ALIASES)
//   chosen: in the BUILT set of source/web/test-chooser.js (the questions can choose it)
//   screen: a test of a result family (source/web/families/*.js through registry.js ids())
// It also links catalogue rows (docs/STATS-LIST.md, e.g. 3.19) to ids, from what the code and job notes already say:
// docs/jobs/job7-map/MAP.md ("catalogue row X.Y" in an id's row), the comments of engine/results/index.mjs and the header
// comments of engine/results/test/register-*.test.mjs ("id (X.Y", "catalogue row X.Y" or "file.mjs (X.Y)" above an id), and
// the ids a STATS-LIST row cites in backticks. A row marked
// A `module:<path>` entry in the ids column (path under tally/, e.g. `module:engine/lm`) says engine-only code with a test and no front-door id; it is never counted as an id.
// "not done" whose mapped id is registered is out of date (tools/stats-status.test.mjs fails on it).
// --check [--strict] tests docs/STATS-LIST.md against the code (see check() below); exit 1 with a plain list on failure.
// Read-only. Usage: node tally/tools/stats-status.mjs [--json] [--id <x>] [--rows] [--check [--strict]]
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const TALLY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = p => path.join(TALLY, p), read = p => readFileSync(at(p), 'utf8');
const require = createRequire(import.meta.url);
const ROW = /\b(\d{1,2}\.\d{1,2})\b/;

export async function status() {
  const { META, ALIASES } = await import(new URL('../engine/results/index.mjs', import.meta.url));
  const engine = new Set([...Object.keys(META), ...Object.keys(ALIASES)]);
  const chooser = read('source/web/test-chooser.js');
  const m = chooser.match(/const BUILT = new Set\(\[([\s\S]*?)\]\)/);
  if (!m) throw new Error('BUILT not found in source/web/test-chooser.js');
  const chosen = new Set([...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]));
  const screen = new Set(require(at('source/web/families/registry.js')).ids());
  const all = [...new Set([...engine, ...chosen, ...screen])].sort();
  const ids = all.map(id => ({ id, engine: engine.has(id), chosen: chosen.has(id), screen: screen.has(id) }));
  const count = k => ids.filter(r => r[k]).length;
  return { ids, engine, chosen, screen, counts: { ids: ids.length, engine: count('engine'), chosen: count('chosen'), screen: count('screen') } };
}

// catalogue row -> ids, each with where it was found
export function rowMap(engine) {
  const map = new Map(), add = (row, id, src) => {
    if (!engine.has(id)) return;
    if (!map.has(row)) map.set(row, new Map());
    map.get(row).set(id, src);
  };
  // MAP.md: "id | family | ... catalogue row X.Y ..."
  for (const line of read('docs/jobs/job7-map/MAP.md').split('\n')) {
    const r = line.match(/catalogue rows? (\d{1,2}\.\d{1,2})/), id = line.split(' | ')[0];
    if (r && line.includes(' | ')) add(r[1], id.trim(), 'docs/jobs/job7-map/MAP.md');
  }
  // comments: "id (X.Y" anywhere; "catalogue row X.Y" on a comment line applies to the ids of the next code line
  const scan = (file, text) => {
    const lines = text.split('\n');
    // a whole-line comment naming rows: "catalogue row X.Y", or "file.mjs (X.Y, ...)"; it applies to the ids of the next code line
    const named = note => {
      const rows = [...(note.match(/catalogue rows? (\d{1,2}\.\d{1,2})/) || []).slice(1, 2)];
      for (const p of note.matchAll(/\.mjs\)? \(([^)]*)\)/g)) if (/^\d{1,2}\.\d{1,2}\b/.test(p[1])) rows.push(...p[1].match(/\b\d{1,2}\.\d{1,2}\b/g));
      return rows;
    };
    lines.forEach((line, i) => {
      const c = line.indexOf('//');
      if (c < 0) return;
      const note = line.slice(c);
      for (const x of note.matchAll(/`?([a-z][a-z0-9_.-]*)`? \((?:catalogue rows? |rows? )?(\d{1,2}\.\d{1,2})\b/g)) add(x[2], x[1], file);
      if (c !== line.search(/\S/)) return;
      const rows = named(note);
      if (!rows.length) return;
      let j = i + 1;
      for (; j < lines.length && lines[j].trim().startsWith('//'); j++) if (named(lines[j]).length) return;   // the next comment names its own rows
      for (const k of (lines[j] || '').matchAll(/(?:^|[\s,{])'?([a-z][a-z0-9_.-]*)'?: \[/g)) for (const r of rows) add(r, k[1], file);
    });
  };
  scan('engine/results/index.mjs', read('engine/results/index.mjs'));
  for (const f of readdirSync(at('engine/results/test')).filter(f => /^register.*\.test\.mjs$/.test(f)).sort()) {
    const text = read('engine/results/test/' + f), head = text.slice(0, text.search(/^import /m));
    scan('engine/results/test/' + f, head);
  }
  // STATS-LIST itself: the ids column is the authority; where it is empty, the older sources above stand
  for (const r of listRows()) {
    if (!r.ids.length) continue;
    map.delete(r.row);
    for (const id of r.ids) add(r.row, id, 'docs/STATS-LIST.md');
  }
  return map;
}

// STATS-LIST rows with their state
// row format: | row | name | state | proof | ids |   (ids: backticked, comma separated, may be empty)
export function parseRows(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^\| (\d{1,2}\.\d{1,2}) \| (.*?) \| (done|partly|not done|not checked) \| ?(.*?) ?\|(?: ?(.*?) ?\|)?\s*$/);
    if (m) {
      const cells = [...(m[5] || '').matchAll(/`([^`\s]+)`/g)].map(x => x[1]);
      // `module:<path>` (a path under tally/) is engine-only code with a test and no front-door id: kept apart, never an id
      rows.push({ row: m[1], name: m[2], state: m[3], proof: m[4], ids: cells.filter(x => !x.startsWith('module:')), modules: cells.filter(x => x.startsWith('module:')).map(x => x.slice(7)) });
    }
  }
  return rows;
}
export function listRows() { return parseRows(read('docs/STATS-LIST.md')); }

// rows marked not done or partly whose mapped id is registered
export function rowCheck(engine) {
  const map = rowMap(engine);
  return listRows().filter(r => r.state !== 'done' && map.has(r.row))
    .map(r => ({ ...r, ids: [...map.get(r.row).keys()], sources: [...new Set(map.get(r.row).values())] }));
}

// The summary table at the top of STATS-LIST: "| done | 243 |" ... "| total | 469 |"
export function summaryCounts(text) {
  const out = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^\| (done|partly|not done|not checked|total) \| (\d+) \|\s*$/);
    if (m && !(m[1] in out)) out[m[1]] = Number(m[2]);
  }
  return out;
}

// Pure check. in: text (STATS-LIST), registered (Set of META keys and aliases), aliases (object alias -> id), meta (array of
// non-alias ids), named(id) (true when a test names the id), noRow (array of {id, reason}).
// out: { errors, warnings } (lists of plain sentences).
//   errors:   (a) a row cites an id that is not registered; (c) the summary counts differ from the rows;
//             (b2) a row says "not done" while a cited id is registered and a test names it.
//   warnings (errors under strict): (b1) a row says "done" with no ids; (d) a registered id cited by no row and not in noRow.
// moduleProblem(path) (optional) returns a sentence when a `module:` path is bad, else ''.
export function check({ text, registered, aliases = {}, meta, named, noRow = [], moduleProblem = () => '' }, strict = false) {
  const rows = parseRows(text), errors = [], warnings = [], doneNone = [];
  const cited = new Set();
  for (const r of rows) {
    for (const id of r.ids) {
      cited.add(id); if (aliases[id]) cited.add(aliases[id]);
      if (!registered.has(id)) errors.push(`row ${r.row} (${r.name}) cites ${id}, which is not registered in engine/results/index.mjs`);
    }
    if (r.state === 'not done') {
      const live = r.ids.filter(id => registered.has(id) && named(id));
      if (live.length) errors.push(`row ${r.row} (${r.name}) says not done, but ${live.join(', ')} is registered and a test names it`);
    }
    for (const mod of r.modules) { const why = moduleProblem(mod); if (why) errors.push(`row ${r.row} (${r.name}) cites module:${mod}: ${why}`); }
    if (r.state === 'done' && !r.ids.length && !r.modules.length) doneNone.push(`row ${r.row} (${r.name}) says done but names no ids or module`);
  }
  const want = summaryCounts(text), have = { total: rows.length };
  for (const k of ['done', 'partly', 'not done', 'not checked']) have[k] = rows.filter(r => r.state === k).length;
  for (const k of Object.keys(have)) if (want[k] !== have[k]) errors.push(`the summary table says ${k} = ${want[k]}, the rows give ${have[k]}`);
  const excused = new Set(noRow.map(x => x.id));
  const orphans = meta.filter(id => !cited.has(id) && !excused.has(id)).sort();
  if (orphans.length) warnings.push(`${orphans.length} registered ids are cited by no row and not in docs/stats-ids-no-row.json: ${orphans.join(', ')}`);
  if (doneNone.length && !strict) warnings.unshift(`${doneNone.length} rows say done but name no ids yet (listed by --strict)`);
  else warnings.unshift(...doneNone);
  return strict ? { errors: [...errors, ...warnings], warnings: [] } : { errors, warnings, orphans };
}

// A module path is under tally/ (no .., not absolute), exists, and a test file (under engine, emmi or tests) names a source file of it.
// fsx: { exists(path), sources(path) -> basenames of the non-test source files at or under the path, corpus: text of all tests }.
export function moduleProblem(mod, fsx) {
  if (!/^\w[\w./-]*$/.test(mod) || mod.includes('..')) return 'the path must be under tally/';
  if (!fsx.exists(mod)) return 'the path does not exist';
  const names = fsx.sources(mod);
  if (!names.length) return 'no source file there';
  return names.some(n => fsx.corpus.includes(n)) ? '' : 'no test file names a file of it';
}

// the real thing: the file, the registry, the tests of engine/ and tests/
export async function checkReal(strict = false) {
  const { META, ALIASES } = await import(new URL('../engine/results/index.mjs', import.meta.url));
  const files = [];
  const walk = d => { for (const f of readdirSync(at(d))) { if (f === 'node_modules' || f.startsWith('.')) continue; const rel = d + '/' + f; statSync(at(rel)).isDirectory() ? walk(rel) : /\.test\.(mjs|cjs|js)$/.test(f) && files.push(rel); } };
  for (const d of ['engine', 'emmi', 'tests']) if (existsSync(at(d))) walk(d);
  const corpus = files.map(read).join('\n');
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const named = id => new RegExp(`\\.${esc(id)}\\b(?!\\.)|'${esc(id)}'|"${esc(id)}"`).test(corpus);
  const noRow = existsSync(at('docs/stats-ids-no-row.json')) ? JSON.parse(read('docs/stats-ids-no-row.json')) : [];
  const isTest = f => /\.test\.(mjs|cjs|js)$/.test(f);
  const sources = p => { const out = [], go = q => { if (!statSync(at(q)).isDirectory()) { if (!isTest(q) && /\.(mjs|cjs|js)$/.test(q)) out.push(path.basename(q)); return; } for (const f of readdirSync(at(q))) if (f !== 'test' && f !== 'node_modules' && !f.startsWith('.')) go(q + '/' + f); }; go(p); return out; };
  const fsx = { exists: p => existsSync(at(p)), sources, corpus };
  return check({ moduleProblem: m => moduleProblem(m, fsx), text: read('docs/STATS-LIST.md'), registered: new Set([...Object.keys(META), ...Object.keys(ALIASES)]), aliases: ALIASES, meta: Object.keys(META), named, noRow }, strict);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), json = args.includes('--json'), one = args.includes('--id') ? args[args.indexOf('--id') + 1] : null;
  if (args.includes('--check')) {
    const strict = args.includes('--strict'), r = await checkReal(strict);
    for (const w of r.warnings) console.log('warning: ' + w);
    if (r.errors.length) { console.log('STATS-LIST check failed:'); for (const e of r.errors) console.log('- ' + e); process.exit(1); }
    const rows = listRows();
    console.log(`STATS-LIST ok: ${rows.length} rows, ${rows.filter(x => x.ids.length).length} with ids, ${rows.filter(x => x.modules.length).length} with modules${r.warnings.length ? ', ' + r.warnings.length + ' warnings' : ''}`);
    process.exit(0);
  }
  const s = await status();
  const ids = one ? s.ids.filter(r => r.id === one) : s.ids;
  if (one && !ids.length) { console.error(`unknown id: ${one}`); process.exit(1); }
  const check = rowCheck(s.engine);
  if (json) {
    console.log(JSON.stringify({ counts: s.counts, ids, rows: one ? undefined : check }, null, 1));
  } else {
    const yn = b => b ? 'yes' : '-', w = Math.max(...ids.map(r => r.id.length), 2);
    console.log(`${'id'.padEnd(w)} | engine | chosen by the questions | result screen`);
    for (const r of ids) console.log(`${r.id.padEnd(w)} | ${yn(r.engine).padEnd(6)} | ${yn(r.chosen).padEnd(23)} | ${yn(r.screen)}`);
    if (!one) {
      const c = s.counts;
      console.log(`\n${c.ids} ids: ${c.engine} in the engine, ${c.chosen} chosen by the questions, ${c.screen} with a result screen`);
      if (args.includes('--rows') || check.length) {
        console.log('\nSTATS-LIST rows not marked done whose mapped id is registered:');
        for (const r of check) console.log(`${r.row} (${r.state}) ${r.name}: ${r.ids.join(', ')}`);
        if (!check.length) console.log('none');
      }
    }
  }
}
