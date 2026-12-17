// Long columns: a spread call (Math.max(...values)) throws RangeError above about 125 000 values, which index.mjs
// returned as reason 'internal_error'. docs/jobs/engine-review-2026-11-29/verify-out-q88/REPORT.md task 2
// (t2_bigcols.mjs) and verify-out-edge1/REPORT.md (distances, tost, auc, worstRank). Each call has one list of about 140 000 values, above the limit (the reports ran 200 000).
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const A = await load();
let s = 12345; const u = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const norm = () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u());
const r3 = v => Math.round(v * 1000) / 1000, N = 140000;
const noCrash = (r, label) => { assert.notEqual(r.reason, 'internal_error', label + ': ' + r.detail); return r; };
const ran = (r, label) => assert.equal(noCrash(r, label).ok, true, label + ': ' + r.reason);

test('welch and welchanova with deaths (worst rank), 140 000 values per group', () => {
  const g = [0, 1, 2].map(k => Array.from({ length: N }, () => r3(10 + 0.01 * k + norm())));
  const w = A.welch([{ values: g[0] }, { values: g[1] }], { missing: { counts: [5, 3], reason: 'died', worse: 'low' } });
  ran(w, 'welch'); assert.equal(w.sensitivity.id, 'worst_rank'); assert.ok(Number.isFinite(w.sensitivity.result.p));
  const m = A.welchanova(g.map(v => ({ values: v })), { missing: { counts: [4, 2, 3], reason: 'died', worse: 'low' } });
  ran(m, 'welchanova'); assert.ok(m.sensitivity.result.pairs.every(q => Number.isFinite(q.p)));
});

test('tost, pairedtost and onesampletost, 140 000 values in a list (edge1 item 16 ran 200 000: R t.test gives a result there, the engine threw)', () => {
  let t = 3; const rnd = () => { t = (t * 16807) % 2147483647; return t / 2147483647; }, nrm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const x = Array.from({ length: N }, nrm), z = Array.from({ length: N }, () => nrm() + 0.01);
  const r = A.tost([{ values: x }, { values: z }], { margins: [-0.1, 0.1] });
  ran(r, 'tost'); assert.equal(r.decision, 'equivalent');
  const a = Array.from({ length: N }, () => r3(10 + norm())), b = a.map(v => r3(v + 0.01 + 0.5 * norm()));
  ran(A.pairedtost([{ values: a }, { values: b }], { margins: [-0.05, 0.05], alpha: 0.05 }), 'pairedtost');
  ran(A.onesampletost([{ values: a.map(v => r3(v - 10)) }], { margins: [-0.05, 0.05], alpha: 0.05, value: 0 }), 'onesampletost');
});

test('gower refuses 140 000 rows by name; mahalanobis runs 1448 rows by 100 columns (R stats::mahalanobis returns 1448 distances)', () => {
  const r = A.gower({ columns: { a: Array.from({ length: N }, () => r3(norm())), b: Array.from({ length: N }, () => (u() < 0.5 ? 'x' : 'y')) } });
  assert.equal(r.ok, false); assert.equal(r.reason, 'too_many_rows');
  const m = A.mahalanobis({ matrix: Array.from({ length: 1448 }, () => Array.from({ length: 100 }, () => u() - 0.5)) });
  ran(m, 'mahalanobis'); assert.equal(m.distance.length, 1448); assert.ok(m.distance.every(Number.isFinite));
});

test('auc, 140 000 subjects with 2 times each', () => {
  const resp = [], time = [], subject = [], group = [];
  for (let i = 0; i < N; i++) for (const t of [0, 1]) { resp.push(((i * 7919 + t * 104729) % 1000) / 100); time.push(t); subject.push(i); group.push(i % 2 ? 'b' : 'a'); }
  ran(A.auc({ resp, time, subject, group }, { response: 'resp', time: 'time', subject: 'subject', group: 'group' }), 'auc');
});

test('competing risks and geeslope, 135 000 rows in one group', () => {
  const n = 150000, n1 = 135000, time = [], status = [], group = [];
  for (let i = 0; i < n; i++) { time.push(r3(-Math.log(u() + 1e-12) * 10)); const q = u(); status.push(q < 0.5 ? 1 : q < 0.8 ? 2 : 0); group.push(i < n1 ? 'A' : 'B'); }
  noCrash(A.competing({ time, status, group }, { cause: 1, order: ['A', 'B'] }), 'competing');
  const y = [], g = [], t = [], sb = [];
  for (let i = 0; i < n; i++) { const tt = i % 4; y.push(u() < 0.3 + 0.05 * tt ? 1 : 0); g.push(i < n1 ? 'A' : 'B'); t.push(tt); sb.push(Math.floor(i / 4)); }
  noCrash(A.geeslope({ y, g, t, s: sb }, { outcome: 'binary', response: 'y', group: 'g', time: 't', subject: 's' }), 'geeslope');
});

test('clustered (GEE) with 131 000 holders in one group; clusteredcat with 131 000 holders', () => {
  const rows = []; for (let i = 0; i < 140000; i++) { const h = i < 10000 ? Math.floor(i / 2) : i < 136000 ? i : 136000 + Math.floor((i - 136000) / 2); rows.push({ group: i < 136000 ? 'A' : 'B', holder: 'h' + h, value: u() < 0.4 ? 1 : 0 }); }
  const c = A.clustered({ groups: ['A', 'B'], rows }, { outcome: 'binary' });
  ran(c, 'clustered'); assert.deepEqual(c.groups[0].holderSize, { min: 1, max: 2, median: 1 });
  const g = [], h = [], y = []; for (let i = 0; i < 131000; i++) { h.push('h' + i); g.push(i % 2 ? 'A' : 'B'); y.push(u() < 0.3 ? 'x' : 'y'); }
  ran(A.clusteredcat({ g, h, y }, { group: 'g', holder: 'h', outcome: 'y' }), 'clusteredcat');
});
