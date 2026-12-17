// End-to-end reference cross-check (job tally-beta-e2e-scipy-crosscheck, 16 Dec 2026): about 400 seeded messy datasheets through
// Tally's real pipeline (the cells as typed -> TallyHandover.build -> TallyEngineAdapter.run -> the engine), each compared with an
// independent Python reference (scipy_ref.py) on the clean data the sheet means. Two checks per scenario:
//   1. reading: the values Tally passed to the test equal the truth (missing tokens, decimal commas, exclusions, replicates);
//   2. numbers: statistic, df, P, estimate, CI, effect size and adjusted P equal the reference for the convention Tally names.
// Run from anywhere:  node tally/tests/e2e-reference-crosscheck/run.mjs [--refresh] [--only <id>] [--dump <key>] [--quiet]
//   --refresh  recompute refs.json with Python (numpy, scipy, statsmodels); without it the committed refs.json is used, and Python
//              runs only when the scenarios changed. Exit code 1 when a genuine numerical or reading bug is found that is not listed
//              in known.json (the known findings, each with its FINDINGS.md number), or a listed Stop or Moderate one is still there.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { scenarios } from './gen.mjs';
import { compare } from './compare.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..', '..');
const argv = process.argv.slice(2), flag = f => argv.includes(f), arg = f => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : null);
const require = createRequire(import.meta.url), web = f => path.join(tally, 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const H = require(web('handover.js')), Adapter = require(web('engine-adapter.js'));
const { load } = await import(pathToFileURL(path.join(tally, 'engine', 'results', 'index.mjs')).href);
const A = await load(); globalThis.TallyEngineA = A;

/* 1. the scenarios and their hash */
let all = scenarios();
const forPy = all.map(s => ({ key: s.key, id: s.id, family: s.family, truth: s.truth }));
const hash = crypto.createHash('sha256').update(JSON.stringify(forPy)).digest('hex');
if (arg('--only')) all = all.filter(s => s.id === arg('--only') || s.family === arg('--only'));
if (arg('--dump')) all = all.filter(s => s.key === arg('--dump'));

/* 2. the reference: refs.json, recomputed when asked or when the scenarios changed */
const refsPath = path.join(here, 'refs.json');
let refs = fs.existsSync(refsPath) ? JSON.parse(fs.readFileSync(refsPath, 'utf8')) : null;
if (flag('--refresh') || !refs || refs.hash !== hash) {
  const tmp = path.join(here, '.scenarios.tmp.json');
  fs.writeFileSync(tmp, JSON.stringify({ hash, scenarios: forPy }));
  const py = spawnSync('python3', ['-I', path.join(here, 'scipy_ref.py'), tmp, refsPath], { stdio: 'inherit' });
  fs.rmSync(tmp, { force: true });
  if (py.status !== 0) { console.error('scipy_ref.py failed: install numpy, scipy, statsmodels and pandas (pip install scipy statsmodels pandas)'); process.exit(2); }
  refs = JSON.parse(fs.readFileSync(refsPath, 'utf8'));
}

/* 3. Tally on every scenario, then the comparison */
const known = JSON.parse(fs.readFileSync(path.join(here, 'known.json'), 'utf8'));
const rows = [];
for (const s of all) {
  let built, x, err = null;
  try {
    built = H.build({ cols: s.cols, labels: s.labels, chosen: s.chosen, options: s.options, engine: A });
    x = built.ok ? await Adapter.run(A, built) : null;
  } catch (e) { err = String(e && e.stack || e).split('\n').slice(0, 3).join(' | '); }
  if (arg('--dump')) { fs.writeSync(1, JSON.stringify({ scenario: s, built: built && { ok: built.ok, reason: built.reason, detail: built.detail, unit: built.unit, left: built.left, warnings: built.warnings, notes: built.notes }, primary: x && x.primary, input: x && x.input, ref: refs.refs[s.key] }, null, 1) + '\n'); continue; }
  const c = err ? { status: 'bug', checks: [{ name: 'pipeline threw', ok: false, sev: 'bug', tally: err }] } : compare(s, built, x, refs.refs[s.key]);
  const k = known.find(q => q.keys.includes(s.key) || (q.match && new RegExp(q.match).test(s.key + ' ' + s.variant)));
  rows.push({ key: s.key, id: s.id, family: s.family, variant: s.variant, seed: s.seed, status: c.status, known: k ? k.finding : null, note: c.note || null,
    failed: c.checks.filter(q => !q.ok).map(q => ({ name: q.name, sev: q.sev, tally: q.tally, ref: q.ref, why: q.why })) });
}
if (arg('--dump')) process.exit(0);

/* 4. the summary and the report */
const count = st => rows.filter(r => r.status === st).length;
const bugs = rows.filter(r => r.status === 'bug'), newBugs = bugs.filter(r => !r.known);
const summary = { scenarios: rows.length, pass: count('pass'), convention: count('convention'), refusedAgree: count('refused-agree'), refusedDesign: count('refused-design'), refusedDefect: count('refused-defect'), bug: bugs.length, newBug: newBugs.length,
  reference: refs.versions, seedBase: 20261216, hash };
if (!arg('--only')) fs.writeFileSync(path.join(here, 'report.json'), JSON.stringify({ summary, rows }, null, 1) + '\n');
const byId = {};
for (const r of rows) { const o = byId[r.id] || (byId[r.id] = { n: 0, pass: 0, convention: 0, refused: 0, bug: 0 }); o.n++; o[r.status === 'pass' ? 'pass' : r.status === 'convention' ? 'convention' : r.status === 'bug' ? 'bug' : 'refused']++; }
const defects = rows.filter(r => r.status === 'refused-defect');
if (!flag('--quiet')) {
  console.log('test           n  pass  conv  refused  bug');
  for (const [id, o] of Object.entries(byId)) console.log(`${id.padEnd(13)} ${String(o.n).padStart(3)} ${String(o.pass).padStart(5)} ${String(o.convention).padStart(5)} ${String(o.refused).padStart(8)} ${String(o.bug).padStart(4)}`);
  for (const r of defects) console.log(`REFUSED VALID DATA ${r.key} [${r.variant}]${r.known ? ' (known: ' + r.known + ')' : ' (NEW)'}: ${r.note}`);
  for (const r of bugs) console.log(`BUG ${r.key} [${r.variant}]${r.known ? ' (known: ' + r.known + ')' : ' (NEW)'}: ` + r.failed.filter(q => q.sev === 'bug').map(q => `${q.name}: Tally ${JSON.stringify(q.tally)} vs ref ${JSON.stringify(q.ref)}`).join('; ').slice(0, 400));
}
console.log(`\n${summary.scenarios} scenarios: ${summary.pass} pass, ${summary.convention} convention differences, ${summary.refusedAgree + summary.refusedDesign + summary.refusedDefect} refused (${summary.refusedAgree} where the reference is also undefined, ${summary.refusedDefect} on data the reference can analyse), ${summary.bug} genuine bugs (${summary.newBug} not yet in known.json).`);
/* exit 1 on a genuine bug not yet listed, or a listed one of severity Stop or Moderate that is still there (known.json); 0 otherwise */
const blocking = bugs.filter(r => { const k = known.find(q => q.finding === r.known); return !k || k.severity === 'Stop' || k.severity === 'Moderate'; });
if (blocking.length) console.log(`Exit 1: ${blocking.length} scenario(s) with a new bug or an open Stop or Moderate finding.`);
process.exit(blocking.length ? 1 : 0);
