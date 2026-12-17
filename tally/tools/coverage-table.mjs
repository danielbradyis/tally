#!/usr/bin/env node
// coverage-table.mjs: the coverage table of forward review Step 1 (tally/docs/jobs/forward-review-2026-12-04/REVIEW.md,
// section 2, row 1). One row per test name the chooser can give (TEST_NAMES in tools/session-tester/choice.js), found
// by running code, never written by hand. Anything the script cannot find is "not found".
//   route:  a seeded walk of answers through the chooser (choice.js openOf, then chooseCore), with the answer values taken
//           from questions.json and the question for each fact from choice.js's own BLOCKERS and openOf tables. The route
//           shown is the walk's shortest set of answers (fewest answers away from DEFAULT) that gives the test.
//   family: the page family that registers the test (source/web/families/registry.js, loaded for real).
//   engine: the engine module whose load() has a function with the test's id (engine/results/*.mjs).
//   R or SciPy: (1) a reference case in engine/reference/cases of kind R or SciPy whose test line calls the id;
//           (2) else a test file that names the id and reads a reference file made with R or SciPy.
//   wired:  yes = a page family and an engine function; partial = one of the two; no = neither.
// Run from tally/: node tools/coverage-table.mjs [out.csv]  (default docs/jobs/2026-12-05-correctness/coverage.csv).
// Read only: it changes no source, engine or test file. MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TALLY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = p => path.relative(TALLY, p).split(path.sep).join('/');
const read = p => fs.readFileSync(path.join(TALLY, p), 'utf8');
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : path.join(TALLY, 'docs/jobs/2026-12-05-correctness/coverage.csv');
const NF = 'not found';

/* ---------- the chooser ---------- */
const { load } = await import(pathToFileURL(path.join(TALLY, 'tools/session-tester/test/load.mjs')).href);
const { facts: gridFacts, G } = await import(pathToFileURL(path.join(TALLY, 'tools/session-tester/test/grid.mjs')).href);
const { C, O } = load();
const NAMES = C.TEST_NAMES, IDS = Object.keys(NAMES);

/* the question (screen) for each fact: choice.js's BLOCKERS and openOf tables */
const choiceSrc = read('tools/session-tester/choice.js');
const SCREEN = {};
for (const b of C.BLOCKERS) SCREEN[b.key] = b.screen;
for (const m of choiceSrc.matchAll(/add\('(\w+)', '(\w+)'/g)) if (!SCREEN[m[1]]) SCREEN[m[1]] = m[2];
/* facts that engine.js outsideFacts() fills (any other fact is set by no question) */
const engineSrc = read('tools/session-tester/engine.js');
const ofBody = engineSrc.slice(engineSrc.indexOf('function outsideFacts()'), engineSrc.indexOf('function obsFacts()'));
const unitBody = engineSrc.slice(engineSrc.indexOf('function outsideUnit('), engineSrc.indexOf('function conductFacts()'));
const filled = k => new RegExp(`[{,\\s]${k}:`).test(ofBody) || new RegExp(`[{,\\s]${k}:`).test(unitBody);

/* answer values: the options of each question in the tester's questions.json, without "not decided" and "not sure"
   (those give no test: job no-guessing) */
const Q = JSON.parse(read('tools/session-tester/questions.json'));
const opts = id => { const s = Q.screens.find(x => x.id === id); return s && Array.isArray(s.options) ? s.options.map(o => o.id).filter(v => v !== 'nd' && v !== 'ns') : []; };
const lit = (body, re) => [...new Set([...body.matchAll(re)].map(m => m[1]))];
const scaleBody = engineSrc.slice(engineSrc.indexOf('function outsideScale()'), engineSrc.indexOf('function outsideReps()'));
const DOM = {
  kind: opts('o_kind'), cross: opts('o_cross'), amounts: opts('o_amounts'), when: opts('o_when'), course: opts('q_course'),
  sexQ: [undefined, ...opts('q_sex')], second: opts('q_second'), secondMix: opts('q_second_mix'), lineQ: [null, ...opts('q_line')],
  again: opts('o_again'), recognisable: opts('o_recognise'), checks: opts('o_when_event'),
  scale: [undefined, ...lit(scaleBody, /(?:return|\?|:) '(\w+)'/g).filter(v => v !== 'ns')], amountWho: [null, ...opts('s_amount_who')],
  unit: G.unit, several: G.several,
  // facts with no question of their own (pack features and facts read elsewhere): values from choice.js's comparisons
  sexApart: [true, false], exposure: [undefined, ...lit(choiceSrc, /f\.exposure === '(\w+)'/g)], covariate: [false, true],
  blocks: [0, 1], amountLevels: [0, 1], reps: [0, 1], allReach: [false, true], linesNamed: [false, true],
};
// the plainest answer of each, first in the ranking of routes (BLOCKERS' own plainest alternative where it is an answer)
const DEFAULT = { kind: 'number', cross: 'one', amounts: 'one', when: 'end', course: 'last', sexQ: undefined, second: 'no', secondMix: 'yes', lineQ: null,
  again: 'no', recognisable: 'yes', checks: 'several', scale: undefined, amountWho: null, unit: 'subject', several: false,
  sexApart: true, exposure: undefined, covariate: false, blocks: 0, amountLevels: 0, reps: 0, allReach: false, linesNamed: false };
const W = { measure: 'the result', subject: 'mouse', subjects: 'mice', holder: 'cage', holders: 'cages', line_one: 'strain' };

/* which keys are asked, given the others (the conditions of questions.json and grid.mjs skip()) */
const asked = (k, a) => {
  switch (k) {
    case 'course': return a.when !== 'end';
    case 'secondMix': return a.second === 'yes';
    case 'again': return a.kind === 'time' && a.cross === 'both';
    case 'recognisable': return a.again === 'yes' && a.unit === 'shared';
    case 'checks': return a.kind === 'time';
    case 'exposure': return a.kind === 'count';
    case 'amountLevels': return a.amounts === 'amounts';
    case 'linesNamed': return a.lineQ != null;
    default: return true;
  }
};
const ORDER = Object.keys(DOM);
function factsOf(a) {
  const f = gridFacts(Object.assign({ again: 'nd', recognisable: 'nd' }, a));
  f.words = W;
  if (!asked('again', a)) delete f.again;
  if (!asked('recognisable', a)) delete f.recognisable;
  f.secondInfo = { name: 'diet', levels: 2, crossed: a.second === 'yes' ? a.secondMix : 'nd' };
  if (a.checks) f.checks = a.checks;
  if (a.scale !== undefined) f.scale = a.scale;
  if (a.amountWho) f.amountWho = a.amountWho;
  f.sexApart = a.sexApart;
  if (a.exposure) f.exposure = a.exposure;
  if (a.covariate) f.covariate = { col: 'weight at the start', label: 'weight at the start' };
  if (a.blocks) f.blocks = [{ col: 'delivery', label: 'the delivery' }];
  if (a.amountLevels) f.amountLevels = [0, 1, 3, 10, 30, 100];
  if (a.allReach) f.allReach = true;
  if (a.linesNamed && f.lines) f.lines = Object.assign({}, f.lines, { named: true, names: ['line', 'control'] });
  if (a.reps) f.reps = { n: 3, min: 2 };
  return f;
}
/* seeded generator (mulberry32): the same table on every run */
let seed = 20261205;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const N_SAMPLES = 500000;
const found = {}, other = {};
const keep = (id, route, cost) => {
  const r = found[id] || (found[id] = { n: 0, cost: Infinity, route: '' });
  r.n++;
  if (cost < r.cost) { r.cost = cost; r.route = route; }
};
const show = v => (v === undefined ? 'not asked' : v === null ? 'not asked' : String(v));
// answer words where the fact's value is not the answer's own id: the unit (grid.mjs), several results, and the log scale
// (engine.js outsideScale: q_zero "no" then q_zero_what "neither" gives log; "yes" gives raw)
const SAY = { unit: { shared: 'o_together=together', pool: 's_pool_which=a pooled reading' }, several: { true: 'q_main=two main results' },
  scale: { log: 'q_zero=no; q_zero_what=neither (log scale)', raw: 'q_zero=yes (no log scale)' } };
function routeText(a) {
  const parts = [];
  for (const k of ORDER) {
    if (!asked(k, a)) continue;
    if (a[k] === DEFAULT[k] && k !== 'kind') continue;
    if (SAY[k] && SAY[k][String(a[k])]) { parts.push(SAY[k][String(a[k])]); continue; }
    const sc = SCREEN[k];
    const val = ['blocks', 'amountLevels', 'reps', 'covariate', 'allReach', 'linesNamed'].includes(k) ? (a[k] ? 'given' : 'none') : show(a[k]);
    const fk = k === 'linesNamed' ? 'named' : k;
    if (sc) parts.push(`${sc}=${val}`);
    else parts.push(`${k}=${val} (${filled(fk) ? 'a fact engine.js outsideFacts fills; no question for it in choice.js tables' : 'set by no question'})`);
  }
  return parts.join('; ');
}
for (let i = 0; i < N_SAMPLES; i++) {
  const a = {};
  for (const k of ORDER) a[k] = rnd() < 0.5 ? DEFAULT[k] : DOM[k][Math.floor(rnd() * DOM[k].length)];
  for (const k of ORDER) if (!asked(k, a)) a[k] = k === 'course' ? undefined : DEFAULT[k];
  if (a.when === 'end') a.course = undefined;
  const f = factsOf(a);
  let ch;
  try { if (C.openOf(f).length) continue; ch = C.chooseCore(f); } catch (e) { continue; }
  if (!ch || !ch.id || ch.describe) continue;
  const cost = ORDER.filter(k => asked(k, a) && a[k] !== DEFAULT[k]).length;
  if (NAMES[ch.id]) keep(ch.id, routeText(a), cost); else other[ch.id] = (other[ch.id] || 0) + 1;
}
/* nothing given on purpose (o_differs = no): observed.js, every route it tests for, every kind of the two measures */
const obsSrc = read('tools/session-tester/observed.js');
const ROUTES = lit(obsSrc, /o\.route === '(\w+)'/g).sort();
const routeLine = r => { const at = engineSrc.indexOf(`'${r}'`, engineSrc.indexOf('function obsRoute()')); return at >= 0 && at < engineSrc.indexOf('function pairMeasure()') ? engineSrc.slice(0, at).split('\n').length : null; };
const share = O.parseShare('3:1');
for (const route of ROUTES) for (const scale of DOM.scale) for (const kind of DOM.kind) for (const kind2 of [null, ...DOM.kind]) for (const by of ['other', 'sex', 'line']) for (const extra of [{}, { rate: true }, { fixed: 10 }, { share }]) {
  const obs = Object.assign({ route, kind, kind2, labelA: 'A', labelB: kind2 ? 'B' : '', holders: { grouped: false, H: 0, per: 4, assumed: false },
    groups: { labels: by === 'sex' ? ['female', 'male'] : ['a', 'b'], by, mixed: by !== 'sex' } }, extra);
  const f = { differs: 'no', obs, kind, words: W, positive: true, blocks: [], tied: [], holders: { shared: false } };
  if (scale !== undefined) f.scale = scale;
  let ch; try { ch = C.chooseCore(f); } catch (e) { continue; }
  if (!ch || !ch.id || ch.describe) continue;
  const ln = routeLine(route);
  const text = `o_differs=no; q_aim leads to the observed route "${route}" (${ln ? 'tools/session-tester/engine.js:' + ln : 'route not found in obsRoute'}); o_kind=${kind}` + (kind2 ? `; second measure kind=${kind2}` : '')
    + (route === 'groups' ? `; groups by ${by}` : '') + (extra.rate ? '; two people measuring' : '') + (extra.fixed != null ? '; a fixed value typed (n_fixed)' : '') + (extra.share ? '; an expected share typed (n_share)' : '') + (scale !== undefined ? `; ${SAY.scale[scale] || SCREEN.scale + '=' + scale}` : '');
  const cost = 1 + (scale !== undefined) + (kind !== 'number') + (kind2 ? 1 : 0) + Object.keys(extra).length + (by !== 'other');
  if (NAMES[ch.id]) keep(ch.id, text, cost); else other[ch.id] = (other[ch.id] || 0) + 1;
}

/* ---------- page families ---------- */
const req = createRequire(import.meta.url);
const R = req(path.join(TALLY, 'source/web/families/registry.js'));
const famOf = id => { try { const F = R.of(id); if (F && F.id && fs.existsSync(path.join(TALLY, 'source/web/families', F.id + '.js'))) return `source/web/families/${F.id}.js`; } catch (e) { /* none */ } return null; };

/* ---------- engine functions ---------- */
// the front door's own map (engine/results/index.mjs META: id -> part, function, fixed options) and the file of each part
// (its LOADERS: a named import, or a dynamic import of ./<part>.mjs)
const idxMod = await import(pathToFileURL(path.join(TALLY, 'engine/results/index.mjs')).href);
const META = idxMod.META, FRONT = await idxMod.load(), UNAVAIL = new Set(FRONT.unavailable || []);
const idx = read('engine/results/index.mjs');
const partFile = part => {
  const named = new RegExp(`\\['${part}', (\\w+)\\]`).exec(idx);
  if (named) { const im = new RegExp(`import \\{ load as ${named[1]} \\} from '\\./([\\w.-]+\\.mjs)'`).exec(idx); if (im) return `engine/results/${im[1]}`; }
  const dyn = new RegExp(`\\['${part}', o => import\\('([^']+)'\\)`).exec(idx);
  if (dyn) return rel(path.resolve(TALLY, 'engine/results', dyn[1]));
  return fs.existsSync(path.join(TALLY, 'engine/results', part + '.mjs')) ? `engine/results/${part}.mjs` : null;
};
const engineOf = id => {
  const m = META[id];
  if (!m || typeof FRONT[id] !== 'function' || UNAVAIL.has(id)) return null;
  const opt = Object.keys(m.options || {}).length ? ' ' + JSON.stringify(m.options) : '';
  return `${partFile(m.part) || 'part ' + m.part + ' (file not found)'}: ${m.fn}${opt}`;
};
/* ---------- R or SciPy checks ---------- */
// a call of the engine function: N.welch(, N['welch'](, call('welch', or a case named for it ({ id: 'welch' ... ); with no
// fixed options, the part's own function as well (M.blandAltman(: the same calculation, called below the front door)
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const fnOf = id => (META[id] && !Object.keys(META[id].options || {}).length && META[id].fn !== id ? META[id].fn : null);
// the function name counts only in a test file that imports the part's own file
const imports = (src, id) => { const f = META[id] && partFile(META[id].part); return !!f && new RegExp(`from '[^']*/${esc(path.basename(f))}'|import\\('[^']*/${esc(path.basename(f))}'\\)`).test(src); };
// with fixed options (logwelch: welch { log: true }), the part's function counts with those options on the same line
const optRe = o => Object.entries(o).map(([k, v]) => `(?=[^\\n]*\\b${k}:\\s*${typeof v === 'string' ? `['"]${esc(v)}['"]` : esc(String(v))})`).join('');
const callIn = (id, src) => {
  const m = META[id], alt = [callRe0(id).source];
  if (m && imports(src, id)) {
    if (fnOf(id)) alt.push(`\\.${fnOf(id)}\\(`, `\\b${fnOf(id)}\\(`);
    else if (Object.keys(m.options || {}).length) alt.push(`\\.${m.fn}\\(${optRe(m.options)}`);
  }
  return new RegExp(alt.join('|'));
};
const callRe0 = id => new RegExp(`\\.${id}\\(|\\[['"]${id}['"]\\]\\s*\\(|\\(\\s*['"]${id}['"]\\s*,|\\b(?:id|test|name):\\s*['"]${id}['"]`);
// (1) reference cases of kind R, SciPy or Python: the first call of a chooser id in the case's test (from the test( line that holds the case's line,
// at most 40 lines up, to 12 lines after it) is the test it checks
const tier1 = {};
const caseDir = path.join(TALLY, 'engine/reference/cases');
for (const file of fs.readdirSync(caseDir).filter(x => x.endsWith('.json')).sort((x, y) => x.localeCompare(y, 'en', { numeric: true }))) {
  const j = JSON.parse(fs.readFileSync(path.join(caseDir, file), 'utf8'));
  for (const c of j.cases || []) {
    const kind = c.reference && c.reference.kind;
    if (kind !== 'R' && kind !== 'SciPy' && kind !== 'Python') continue;
    const tf = c.test && c.test.file, line = c.test && c.test.line;
    if (!tf || !line || !fs.existsSync(path.join(TALLY, tf))) continue;
    const all = read(tf).split('\n');
    let start = line - 1;
    for (let i = line - 1; i >= Math.max(0, line - 41); i--) if (/^\s*(?:test|it)\(/.test(all[i])) { start = i; break; }
    const win = all.slice(start, line + 12).join('\n');
    let best = null;
    const tsrc = all.join('\n');
    for (const id of IDS) { const m = callIn(id, tsrc).exec(win); if (m && (!best || m.index < best.at || (m.index === best.at && id.length > best.id.length))) best = { id, at: m.index }; }
    if (!best) continue;
    const t = tier1[best.id] || (tier1[best.id] = { kinds: new Set(), cases: new Set(), first: `${tf}:${line}` });
    t.kinds.add(kind); t.cases.add(String(j.statistic.id));
  }
}
// (2) engine test files that compare with an outside tool: the tool is named in the file's opening comment or at the head
// of a JSON file it reads (or pasted into it as REF). The id is called, or is a row of a table of cases (['welch', ...] or { id: 'welch' }), and from
// 2 lines before to 2 after it the test reads a variable bound to such a JSON file (or one taken from it, or a case
// callback's R. or ref.); or the file is named for the id (icluster-r.test.mjs) and calls it. The tools: R (an R version,
// "in R", an .R script), SciPy, and Python (statsmodels, pingouin) without SciPy.
const TOOL = t => { const k = []; if (/\bR \d+\.\d+|\bin R\b|\.R\b|"R"|\bR \(|\bR,\s|\bR's\b/.test(t)) k.push('R'); if (/scipy/i.test(t)) k.push('SciPy'); else if (/statsmodels|pingouin/i.test(t)) k.push('Python'); return k; };
const testFiles = [];
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) { const p = path.join(d, e.name); if (e.isDirectory() && e.name !== 'node_modules') walk(p); else if (/\.test\.mjs$/.test(e.name)) testFiles.push(p); } };
walk(path.join(TALLY, 'engine'));
const tier2 = {};
for (const tf of testFiles) {
  const src = fs.readFileSync(tf, 'utf8'), lines = src.split('\n');
  const head = lines.slice(0, lines.findIndex(l => /^import\b/.test(l)) + 1 || 30).filter(l => /^\s*\/\//.test(l)).join('\n');
  const names = [...new Set([...src.matchAll(/['"`]([^'"`\n]+\.json)['"`]/g)].map(m => m[1]))];
  const found = names.map(n => [n, [path.resolve(path.dirname(tf), n), path.resolve(path.dirname(tf), 'fixtures', path.basename(n))].find(p => fs.existsSync(p))]).filter(([, p]) => p);
  const kinds = new Set(TOOL(head));
  for (const [, p] of found) TOOL(fs.readFileSync(p, 'utf8').slice(0, 4000)).forEach(k => kinds.add(k));
  if (!kinds.size) continue;
  const vars = new Set(['ref', 'REF', 'refs', 'want']);
  if (/\(\s*\w+\s*,\s*R\s*\)\s*=>/.test(src)) vars.add('R');   // a case callback (r, R) => ...: R is the reference
  for (const n of names) for (const m of src.matchAll(new RegExp(`(?:const|let|var)\\s+(\\w+)\\s*=[^;\\n]*${esc(n)}`, 'g'))) vars.add(m[1]);
  for (let grew = true; grew;) { grew = false; for (const m of src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*(\w+)\s*[.[(]/g)) if (vars.has(m[2]) && !vars.has(m[1])) { vars.add(m[1]); grew = true; } }
  const useRe = new RegExp(`\\b(?:${[...vars].map(esc).join('|')})\\s*(?:\\.|\\[|\\))`);
  const base = path.basename(tf, '.test.mjs').replace(/-r$/, '');
  for (const id of IDS) {
    const rowRe = new RegExp(`\\[\\s*['"]${id}['"]\\s*,`), cre = callIn(id, src);
    let ok = base === id && cre.test(src);
    for (let i = 0; !ok && i < lines.length; i++) if ((cre.test(lines[i]) || rowRe.test(lines[i])) && useRe.test(lines.slice(Math.max(0, i - 2), i + 3).join('\n'))) { ok = true; }
    if (ok) (tier2[id] || (tier2[id] = [])).push(`${[...kinds].sort().join('+')}: ${rel(tf)}`);
  }
}
const rOf = id => {
  const out = [];
  if (tier1[id]) out.push(`${[...tier1[id].kinds].sort().join('+')}: reference cases ${[...tier1[id].cases].sort((x, y) => x.localeCompare(y, 'en', { numeric: true })).join(' ')} (first at ${tier1[id].first})`);
  if (tier2[id]) out.push(tier2[id].slice(0, 3).join(' | ') + (tier2[id].length > 3 ? ` | +${tier2[id].length - 3} more` : ''));
  return out.length ? out.join(' | ') : 'none';
};

/* ---------- the table ---------- */
const csv = v => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const rows = [['test id', 'test name', 'question route', 'walk hits', 'page family', 'engine function', 'R or SciPy check', 'wired']];
for (const id of IDS) {
  const fam = famOf(id), eng = engineOf(id), r = found[id];
  rows.push([id, NAMES[id], r ? r.route : NF, r ? r.n : 0, fam || NF, eng || NF, rOf(id), fam && eng ? 'yes' : fam || eng ? 'partial' : 'no']);
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, rows.map(r => r.map(csv).join(',')).join('\n') + '\n');
const body = rows.slice(1), count = (j, f) => body.filter(r => f(r[j])).length;
console.log(`${rel(OUT)}: ${body.length} rows; route ${count(2, v => v !== NF)}; page family ${count(4, v => v !== NF)}; engine function ${count(5, v => v !== NF)}; R or SciPy check ${count(6, v => /(?:^|[ +|])(?:R|SciPy)(?=[+:])/.test(v))}, Python only ${count(6, v => v !== 'none' && !/(?:^|[ +|])(?:R|SciPy)(?=[+:])/.test(v))}, none ${count(6, v => v === 'none')}; wired yes ${count(7, v => v === 'yes')}, partial ${count(7, v => v === 'partial')}, no ${count(7, v => v === 'no')}`);
if (Object.keys(other).length) console.log('ids the chooser gave that are not in TEST_NAMES:', JSON.stringify(other));
