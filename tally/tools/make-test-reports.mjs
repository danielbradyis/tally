#!/usr/bin/env node
// A report for each statistical test (spec TS-Z-11, ROAD rows 7 and 35). Run in tally/:
//   node tools/make-test-reports.mjs                 every statistic marked done in docs/STATS-LIST.md
//   node tools/make-test-reports.mjs --only 2.1,3.2  some of them (the index keeps the others as they were)
// For each done row: runs its proof tests unchanged while recording what they compare (tools/test-reports/capture.mjs),
// keeps the comparisons whose expected number is stored as an outside tool's answer (R, SciPy, ...), writes the
// reference-case file engine/reference/cases/<id>.json and the page docs/test-reports/<id>.md, then the index.
// A row with no outside reference is written as "no outside reference found" with the places searched, never as passed.
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync, mkdtempSync } from 'node:fs';
import { join, resolve, relative, dirname } from 'node:path';
import { tmpdir, cpus } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, within } from '../engine/reference/case-format.mjs';
import { parseStatsList, proofFiles, joinFile, checksForRow, buildCaseFile, pageResult, partResults, rowResult, renderPage, renderIndex, pageName, caseFileText, referenceLabel } from './test-reports/lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

function listTests(root) {
  const out = [];
  const walk = dir => {
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === 'target' || e.name === 'dist' || e.name.startsWith('.')) continue;
      const p = dir ? dir + '/' + e.name : e.name;
      if (e.isDirectory()) walk(p); else if (/\.test\.(mjs|cjs|js)$/.test(e.name)) out.push(p);
    }
  };
  walk('');
  return out;
}

function runTest(root, file, tmp, timeoutMs) {
  return new Promise(done => {
    const outFile = join(tmp, file.replace(/[^\w.-]/g, '_') + '.json');
    const child = spawn(process.execPath, ['--import', pathToFileURL(join(HERE, 'test-reports/capture.mjs')).href, file], { cwd: root, env: { ...process.env, TALLY_EVIDENCE_OUT: outFile, NODE_OPTIONS: '', NODE_TEST_CONTEXT: undefined }, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '', timedOut = false;
    child.stdout.on('data', d => { text += d; if (text.length > 4e6) text = text.slice(-2e6); });
    child.stderr.on('data', d => { text += d; if (text.length > 4e6) text = text.slice(-2e6); });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.on('close', code => {
      clearTimeout(timer);
      const n = k => { const m = new RegExp(`^# ${k} (\\d+)`, 'm').exec(text) || new RegExp(`^ℹ ${k} (\\d+)`, 'm').exec(text); return m ? Number(m[1]) : null; };
      let evidence = { records: [], jsonRead: [], wrapped: [], skipped: [] };
      try { evidence = JSON.parse(readFileSync(outFile, 'utf8')); } catch { /* the run wrote nothing */ }
      const run = { file, exitCode: code, tests: n('tests'), pass: n('pass'), fail: n('fail'), todo: n('todo'), skipped: n('skipped') };
      if (timedOut) run.note = 'stopped after the time limit';
      else if (run.tests === null) {
        // a test written as a plain script: its own "n pass, m fail" line, else the way it ended
        const m = /^(\d+) pass(?:ed)?, (\d+) fail(?:ed)?\s*$/m.exec(text);
        if (m) { run.pass = Number(m[1]); run.fail = Number(m[2]); run.tests = run.pass + run.fail; } else { run.tests = 0; run.pass = 0; run.fail = 0; run.note = code === 0 ? 'a plain script with no count of tests; it ended without error' : `a plain script; it ended with code ${code}`; }
      }
      else if (code !== 0 && !run.fail) run.note = `ended with code ${code}`;
      done({ run, evidence });
    });
  });
}

async function pool(items, size, work) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await work(items[i], i); } }));
  return out;
}

const getAt = (json, ptr) => { let v = json; for (const s of ptr.split('/').slice(1)) { if (v === null || typeof v !== 'object') return undefined; v = v[s.replace(/~1/g, '/').replace(/~0/g, '~')]; } return v; };
const dotted = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);

// a case written by hand with obtain.by = engine-call: run the named engine function and read the values
async function runByHand(root, file) {
  const obtained = [];
  for (const c of file.cases) {
    const list = [];
    let result, why = '';
    if (c.obtain.by === 'engine-call') {
      try {
        const mod = await import(pathToFileURL(join(root, c.obtain.module)).href);
        const api = c.obtain.load ? await mod.load() : mod;
        result = await api[c.obtain.fn](...c.obtain.args);
      } catch (e) { why = String(e && e.message); }
    }
    for (const e of c.expected) {
      const got = result === undefined ? NaN : dotted(result, c.obtain.read[e.name]);
      const inTol = c.obtain.by === 'engine-call' ? within(got, e.value, e.tolerance) : null;
      const verdict = inTol === true ? 'pass' : inTol === false ? 'FAIL' : 'not judged';
      list.push({ name: e.name, got: typeof got === 'number' ? got : NaN, verdict, ok: verdict === 'pass', line: c.test.line || 0, why });
    }
    obtained.push(list);
  }
  const hand = c => c.reference.kind === 'independent code', n = (pick, v) => file.cases.reduce((s, c, i) => s + (pick(c) ? obtained[i].filter(o => o.verdict === v).length : 0), 0);
  const recorded = { cases: file.cases.length, values: obtained.flat().length, pass: n(c => !hand(c), 'pass'), handPass: n(hand, 'pass'), notJudged: n(() => true, 'not judged'), fail: n(() => true, 'FAIL'), libCases: file.cases.filter(c => !hand(c)).length, handCases: file.cases.filter(hand).length };
  return { file, obtained, recorded };
}

// hand-written cases first, then the cases read from the proof tests; the counts are added
function joinBuilt(hand, derived) {
  const recorded = {};
  for (const k of Object.keys(hand.recorded)) recorded[k] = hand.recorded[k] + (derived.recorded[k] || 0);
  const ids = new Set(hand.file.cases.map(c => c.id));
  const cases = derived.file.cases.map(c => { let id = c.id; for (let n = 2; ids.has(id); n++) id = `${c.id} (${n})`; ids.add(id); return id === c.id ? c : { ...c, id }; });
  return { file: { ...hand.file, cases: [...hand.file.cases, ...cases] }, obtained: [...hand.obtained, ...derived.obtained], recorded };
}
// the parts of a row as the hand-written cases show them: a part's pattern is read against each case's id and the names of
// its values, as partResults does for the cases read from the tests
function handParts(hand, rules) {
  return Object.entries(rules).map(([name, pattern]) => {
    const re = pattern ? new RegExp(pattern, 'i') : null;
    let cases = 0, pass = 0, handPass = 0, notJudged = 0, fail = 0;
    hand.file.cases.forEach((c, i) => {
      const whole = re && re.test(c.id), mine = hand.obtained[i].filter(o => whole || (re && re.test(o.name)));
      if (!mine.length) return;
      cases++;
      for (const o of mine) { if (o.verdict === 'FAIL') fail++; else if (o.verdict === 'not judged') notJudged++; else if (c.reference.kind === 'independent code') handPass++; else pass++; }
    });
    if (!cases) return { name, result: 'NO OUTSIDE REFERENCE FOUND', cases: 0, values: 0 };
    return { name, result: fail ? 'FAIL' : pass ? 'PASS' : handPass ? 'HAND-WRITTEN CHECK' : 'NOT JUDGED', cases, values: pass + handPass };
  });
}
// a part's result from both sources: a failure in either stays a failure; otherwise the better of the two; counts are added
const PART_RANK = { PASS: 4, 'HAND-WRITTEN CHECK': 3, 'NOT JUDGED': 2, 'NO OUTSIDE REFERENCE FOUND': 1 };
function joinParts(a, b) {
  return a.map((pa, i) => {
    const pb = b[i], result = pa.result === 'FAIL' || pb.result === 'FAIL' ? 'FAIL' : PART_RANK[pa.result] >= PART_RANK[pb.result] ? pa.result : pb.result;
    return { name: pa.name, result, cases: pa.cases + pb.cases, values: pa.values + pb.values };
  });
}

export async function makeReports(options = {}) {
  const root = resolve(options.root || join(HERE, '..'));
  const listPath = join(root, options.list || 'docs/STATS-LIST.md');
  const outDir = join(root, options.out || 'docs/test-reports'), caseDir = join(root, options.cases || 'engine/reference/cases'), handDir = join(root, options.byHand || 'engine/reference/cases-by-hand');
  const date = options.date || new Date().toISOString().slice(0, 10);
  let commit = options.commit;
  if (!commit) { try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { commit = 'unknown'; } }
  const meta = { date, commit, node: process.version };
  const all = parseStatsList(readFileSync(listPath, 'utf8')), done = all.filter(r => r.state === 'done');
  const rows = options.only ? done.filter(r => options.only.includes(r.id)) : done;
  const tests = listTests(root);
  const selectPath = join(root, options.select || 'tools/test-reports/selectors.json');
  const selectors = existsSync(selectPath) ? JSON.parse(readFileSync(selectPath, 'utf8')) : {};

  const proof = new Map(done.map(r => [r.id, proofFiles(r.proof, tests)]));
  // a hand rule may name test files STATS-LIST does not: in "files", or as the keys of a per-file "match"
  for (const [id, s] of Object.entries(selectors)) {
    if (!proof.has(id)) continue;
    const p = proof.get(id), named = [...(s.files || []), ...(s.match && typeof s.match === 'object' ? Object.keys(s.match) : [])];
    for (const n of named) { const hits = tests.filter(f => f === n || f.endsWith('/' + n)); if (hits.length === 1) { if (!p.found.includes(hits[0])) p.found.push(hits[0]); } else throw new Error(`selectors.json ${id}: "${n}" names ${hits.length} test files`); }
  }
  const sharedBy = new Map();
  for (const p of proof.values()) for (const f of p.found) sharedBy.set(f, (sharedBy.get(f) || 0) + 1);
  const files = [...new Set(rows.flatMap(r => proof.get(r.id).found))];

  const tmp = mkdtempSync(join(tmpdir(), 'tally-test-reports-'));
  const log = options.quiet ? () => {} : s => process.stderr.write(s + '\n');
  const rel = p => relative(root, p).split('\\').join('/');
  const results = new Map();
  await pool(files, options.jobs || Math.max(1, Math.min(4, cpus().length)), async file => {
    const cached = options.cacheDir ? join(options.cacheDir, file.replace(/[^\w.-]/g, '_') + '.json') : '';
    let run, evidence;
    if (cached && existsSync(cached)) ({ run, evidence } = JSON.parse(readFileSync(cached, 'utf8')));
    else { ({ run, evidence } = await runTest(root, file, tmp, options.timeoutMs || 15 * 60 * 1000)); if (cached) { mkdirSync(options.cacheDir, { recursive: true }); writeFileSync(cached, JSON.stringify({ run, evidence })); } }
    const sources = {}, jsons = {};
    for (const f of new Set([file, ...(evidence.records || []).map(r => rel(r.file))])) { try { sources[f] = readFileSync(join(root, f), 'utf8'); } catch { /* outside the program folder */ } }
    for (const j of evidence.jsonRead || []) { const r = rel(j); if (r.startsWith('..')) continue; try { jsons[r] = JSON.parse(readFileSync(j, 'utf8')); } catch { /* not JSON after all */ } }
    const joined = joinFile(file, evidence, sources, jsons, rel, run.fail > 0 || run.exitCode !== 0);
    results.set(file, { run, joined, jsonRead: Object.keys(jsons), helpers: (evidence.wrapped || []).flatMap(w => w.helpers), recorded: (evidence.records || []).length, jsons });
    log(`${run.fail || run.exitCode ? 'FAIL' : 'ok  '} ${file}: ${run.tests} tests, ${joined.checks.length} reference values, ${joined.others} other comparisons`);
  });
  rmSync(tmp, { recursive: true, force: true });
  if (options.dump) {
    const d = {};
    for (const [f, r] of results) { const m = new Map(); for (const c of r.joined.checks) { const k = `${c.caseId} || ${c.fn} || ${c.tool.kind}`; m.set(k, (m.get(k) || 0) + 1); } d[f] = { sharedBy: sharedBy.get(f), rows: done.filter(x => proof.get(x.id).found.includes(f)).map(x => `${x.id} ${x.name}`), cases: Object.fromEntries(m) }; }
    writeFileSync(options.dump, JSON.stringify(d, null, 1));
  }

  mkdirSync(outDir, { recursive: true }); mkdirSync(caseDir, { recursive: true });
  const summaryPath = join(outDir, 'summary.json');
  const summary = existsSync(summaryPath) && options.only ? JSON.parse(readFileSync(summaryPath, 'utf8')) : {};
  const knownIds = new Set(all.map(r => r.id));
  const jsonCache = new Map();
  const dataText = d => {
    if (!d || typeof d !== 'object' || !('storedIn' in d)) return d === undefined ? '' : JSON.stringify(d);
    if (!d.storedIn.endsWith('.json') || !String(d.at).startsWith('/')) return '';
    if (!jsonCache.has(d.storedIn)) { try { jsonCache.set(d.storedIn, JSON.parse(readFileSync(join(root, d.storedIn), 'utf8'))); } catch { jsonCache.set(d.storedIn, null); } }
    const v = getAt(jsonCache.get(d.storedIn), d.at);
    return v === undefined ? '' : JSON.stringify(v);
  };

  for (const row of rows) {
    const p = proof.get(row.id), runs = p.found.map(f => results.get(f).run), how = [], searched = [];
    let checks = [], others = 0;
    for (const f of p.found) {
      const r = results.get(f), sel = checksForRow(row, r.joined.checks, sharedBy.get(f), selectors[row.id] ? { ...selectors[row.id], file: f } : undefined);
      checks = checks.concat(sel.checks); others += r.joined.others;
      how.push(`${f}: ${sel.checks.length} of ${r.joined.checks.length} reference values; ${sel.how}.`);
      searched.push(`${f}: ${r.run.tests} tests run (${r.run.pass} passed, ${r.run.fail} failed); ${r.recorded} comparisons recorded through ${r.helpers.length ? 'the helpers ' + [...new Set(r.helpers)].join(', ') : 'no comparison helper (the test compares in a way the recorder cannot read)'}; ${r.joined.checks.length} of them match a stored outside answer${r.joined.checks.length ? `, ${sel.checks.length} of those are this statistic's own (${sel.how})` : ''}; JSON read by the test: ${r.jsonRead.length ? r.jsonRead.join(', ') : 'none'}${r.joined.unnamed.length ? `; numbers stored in ${r.joined.unnamed.join(', ')} name no outside tool` : ''}; comments of the test file searched for R, SciPy and other tool names beside each expected number.`);
    }
    for (const n of p.notFound) searched.push(`${n}: named in STATS-LIST.md, no such test file under tally/.`);
    if (!p.found.length && !p.notFound.length) searched.push(`STATS-LIST.md names no test file for this row (its proof text: "${row.proof.slice(0, 200)}").`);

    // a file written by hand stands beside the cases read from the proof tests: both are shown and counted (refs-now, 28 Nov 2026)
    let hand = null, derived = null;
    const handPath = join(handDir, row.id + '.json');
    if (existsSync(handPath)) {
      const file = JSON.parse(readFileSync(handPath, 'utf8')), problems = check(file, { knownIds });
      if (problems.length) searched.push(`${rel(handPath)}: not used, ${problems.join('; ')}.`);
      else { hand = await runByHand(root, file); how.push(`${rel(handPath)}: written by hand, Tally's engine called directly.`); }
    }
    if (checks.length) {
      derived = buildCaseFile(row, checks);
      const problems = check(derived.file, { knownIds });
      if (problems.length) throw new Error(`reference cases of ${row.id} are not sound: ${problems.slice(0, 5).join('; ')}`);
    }
    const byHand = !!hand, built = hand && derived ? joinBuilt(hand, derived) : hand || derived;
    const caseFile = built ? built.file : null, obtained = built ? built.obtained : null, recorded = built ? built.recorded : null;
    const testsFailed = runs.some(r => r.fail > 0 || r.exitCode !== 0);
    const partRules = selectors[row.id] && selectors[row.id].parts;
    const fromTests = partRules ? partResults(row, checks, partRules, testsFailed) : undefined;
    const parts = partRules && hand ? joinParts(fromTests, handParts(hand, partRules)) : fromTests;
    const result = rowResult(pageResult(built, testsFailed), parts);
    const casePath = join(caseDir, row.id + '.json');
    if (derived) writeFileSync(casePath, caseFileText(derived.file)); else if (existsSync(casePath)) rmSync(casePath);
    const page = renderPage({ row, result, caseFile, obtained, recorded, parts, runs, notFound: p.notFound, searched, others, how }, meta, dataText);
    const link = `[engine/reference/cases/${row.id}.json](../../engine/reference/cases/${row.id}.json)`, handLink = `[engine/reference/cases-by-hand/${row.id}.json](../../engine/reference/cases-by-hand/${row.id}.json)`;
    writeFileSync(join(outDir, pageName(row.id)), byHand ? page.replace(link, derived ? `${handLink} (written by hand) and ${link} (read from the proof tests)` : handLink) : page);
    const kinds = caseFile ? referenceLabel(caseFile) : '';
    summary[row.id] = { id: row.id, name: row.name, result, reference: kinds, cases: recorded ? recorded.cases : 0, values: recorded ? recorded.pass + recorded.handPass : 0, notJudged: recorded ? recorded.notJudged : 0, outside: obtained ? obtained.flat().filter(o => o.outside).length : 0, testsFailed, ...(parts ? { parts } : {}) };
  }
  for (const id of Object.keys(summary)) if (!done.some(r => r.id === id)) delete summary[id];
  const ordered = Object.fromEntries(done.filter(r => summary[r.id]).map(r => [r.id, summary[r.id]]));
  writeFileSync(summaryPath, JSON.stringify(ordered, null, 1) + '\n');
  writeFileSync(join(outDir, 'README.md'), renderIndex(ordered, meta, done));
  const count = k => Object.values(ordered).filter(r => r.result === k).length;
  return { rows: rows.length, done: done.length, pass: count('PASS'), passInPart: count('PASS IN PART'), handWritten: count('HAND-WRITTEN CHECK'), notJudged: count('NOT JUDGED'), fail: count('FAIL'), noReference: count('NO OUTSIDE REFERENCE FOUND'), summary: ordered };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const r = await makeReports({ only: arg('--only') ? arg('--only').split(',') : undefined, date: arg('--date'), jobs: arg('--jobs') ? Number(arg('--jobs')) : undefined, cacheDir: arg('--cache'), dump: arg('--dump') });
  console.log(`pages written ${r.rows} of ${r.done} done statistics; so far pass ${r.pass}, pass in part ${r.passInPart}, hand-written check only ${r.handWritten}, not judged ${r.notJudged}, fail ${r.fail}, no outside reference found ${r.noReference}`);
}
