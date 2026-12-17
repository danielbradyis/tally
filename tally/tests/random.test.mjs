// Tally's statistics engine against seeded random reference cases from SciPy and statsmodels
// (tests/refs-random.json, made by tests/random/make_refs_random.py; method and tolerances in
// docs/statistics-verification.md). Also checks that every refusal is clean: { ok: false, status, message },
// and that no result that claims ok carries NaN where a number is expected.
// Run from tally/:  node --test tests/random.test.mjs   (TALLY_ENGINE=page checks the copy in Tally.html)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const fromPage = process.env.TALLY_ENGINE === 'page';
function engineCode() {
  if (!fromPage) return fs.readFileSync(path.join(here, '..', 'source', 'web', 'stats.js'), 'utf8');
  const page = fs.readFileSync(path.join(here, '..', 'Tally.html'), 'utf8');
  const a = page.indexOf('/* @@begin stats.js */'), b = page.indexOf('/* @@end stats.js */');
  assert.ok(a >= 0 && b > a, 'Tally.html does not contain the engine markers');
  return page.slice(a, b);
}
const ctx = {};
vm.createContext(ctx);
vm.runInContext(engineCode(), ctx);
const S = ctx.Stats;
const refs = JSON.parse(fs.readFileSync(path.join(here, 'refs-random.json'), 'utf8'));

const num = v => (v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : v === 'NaN' ? NaN : v);
const field = (res, key) => (key === 'value' ? res : key.split('.').reduce((v, k) => (v == null ? v : v[k]), res));
const isP = key => key === 'p' || key.endsWith('.p') || key === 'pUncorrected';
function close(got, want, { rtol, atol }) {
  if (want === null) return got === null || got === undefined;
  if (typeof want !== 'number') return got === want;
  if (Number.isNaN(want)) return Number.isNaN(got);
  if (!Number.isFinite(want)) return got === want;
  return typeof got === 'number' && Number.isFinite(got) && Math.abs(got - want) <= atol + rtol * Math.abs(want);
}
const args = c => c.args.map(a => (a === null ? undefined : a));
const short = c => `${c.fn}(${c.note})`;

/* Every number reachable in an ok result is finite or an intentional infinity, never NaN, apart from fields
   documented as "not estimable", listed by function. */
function nanPaths(v, at = '', out = []) {
  if (typeof v === 'number') { if (Number.isNaN(v)) out.push(at); }
  else if (v && typeof v === 'object') for (const [k, w] of Object.entries(v)) nanPaths(w, at ? `${at}.${k}` : k, out);
  return out;
}
const NAN_ALLOWED = { kaplanMeier: /^medianCi\.\d$/, fisherExact: /^sampleOddsRatio$/, cohenKappa: /^(z|p|ci\.\d)$/, fourPL: /^r2$/ };

/* Faults found by this check (job H) and fixed in job O, 11 November 2026 (docs/statistics-verification.md,
   "Faults found"). Each keeps its own test, so a return of the fault is named in the run. */
const FIXED = [
  { id: 'F1', why: 'fourPL fits a well-determined curve with one concentration on the slope (it used to settle on a step)',
    is: c => c.knownFault === 'F1' },
  { id: 'F2', why: 'spearman p is exact for n <= 20 without ties and n <= 9 with ties; AS 89 above, bounded at 0.001',
    is: c => c.fn === 'spearman' && /^(exact|R cor\.test)/.test(c.source || '') },
  { id: 'F3', why: 'tInv stays accurate for p far below 1e-12 (relative stopping rule)',
    is: c => c.fn === 'tInv' && /deep tail/.test(c.note) },
];
const known = c => FIXED.find(k => k.is(c));

function problems(c) {
  const bad = [];
  let res;
  try { res = S[c.fn](...args(c)); } catch (e) { return [`${short(c)} threw ${e.message}`]; }
  if (c.refuse) {
    const clean = res && res.ok === false && typeof res.status === 'string' && res.status && typeof res.message === 'string' && res.message.length > 10;
    return clean ? [] : [`${short(c)} should refuse cleanly (${c.note}); got ${JSON.stringify(res).slice(0, 160)}`];
  }
  if (res && typeof res === 'object' && !Array.isArray(res) && !ArrayBuffer.isView(res) && res.ok === false) return [`${short(c)} refused: ${res.status}`];
  if (res && res.ok === true) { const allow = NAN_ALLOWED[c.fn], n = nanPaths(res).filter(k => !(allow && allow.test(k))); if (n.length) bad.push(`${short(c)} NaN in ${n.slice(0, 4).join(', ')}`); }
  if (c.montecarlo) {
    const ok = /montecarlo/.test(res.method) && Math.abs(res.p - c.expect.p) <= 4 * res.mcError + 1e-12 && res.U1 === c.expect.U1;
    return ok ? bad : bad.concat(`${short(c)} Monte Carlo p ${res.p} (${res.method}, error ${res.mcError}) vs exact ${c.expect.p}`);
  }
  /* a curve fit may find a lower minimum than the reference; it must never find a worse one */
  if (c.sseAtMost !== undefined && !(res.sse <= c.sseAtMost * (1 + 1e-9))) bad.push(`${short(c)} SSE ${res.sse} worse than the reference ${c.sseAtMost}`);
  for (const [k, w0] of Object.entries(c.expect)) {
    if (c.sseAtMost !== undefined && res.sse < c.sseAtMost * (1 - 1e-12)) break;   /* Tally's fit is better: the reference parameters are not the minimum */
    const tol = isP(k) ? c.ptol : c.tol, got = field(res, k);
    if (Array.isArray(w0)) {
      const g = got && Array.from(got);
      if (!g || g.length !== w0.length) { bad.push(`${short(c)} ${k}: length ${g && g.length} vs ${w0.length}`); continue; }
      w0.forEach((w, i) => { if (!close(g[i], num(w), tol)) bad.push(`${short(c)} ${k}[${i}]: got ${g[i]}, ${c.source} ${w}`); });
    } else if (!close(got, num(w0), tol)) bad.push(`${short(c)} ${k}: got ${got}, ${c.source} ${w0} (rtol ${tol.rtol})`);
  }
  return bad;
}

for (const k of FIXED) {
  const cs = refs.cases.filter(k.is);
  test(`fixed fault ${k.id} (${cs.length} cases): ${k.why}`, () => {
    assert.ok(cs.length > 0, 'the fixture cases for this fault are missing');
    const bad = cs.flatMap(problems);
    assert.equal(bad.length, 0, `\n${bad.length} mismatches:\n` + bad.slice(0, 10).join('\n'));
  });
}

const groups = {};
for (const c of refs.cases) if (!known(c)) (groups[c.fn] ||= []).push(c);
for (const [fn, cs] of Object.entries(groups)) {
  test(`${fn}: ${cs.length} random cases against ${[...new Set(cs.map(c => c.source || 'refusal'))].length} reference route(s)`, () => {
    assert.equal(typeof S[fn], 'function', `the engine has no ${fn}`);
    const bad = cs.flatMap(problems);
    assert.equal(bad.length, 0, `\n${bad.length} mismatches:\n` + bad.slice(0, 40).join('\n'));
  });
}

test(`fixture: ${refs.cases.length} cases, seed ${refs.seed}, SciPy ${refs.versions.scipy}, statsmodels ${refs.versions.statsmodels}${fromPage ? ', copy in Tally.html' : ''}`, () => {
  assert.ok(refs.cases.length > 1000);
});
