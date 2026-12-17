// engine-fix-2 (29 Nov 2026): the reference files written by the confirmation run of 29 Nov 2026
// (docs/jobs/engine-review-2026-11-29/verify-out/refs/, REPORT.md "refs-*.R scripts") kept as permanent tests.
// Every case that calls the engine (obtain.by = "engine-call") is run and each number compared at the case's own
// tolerance (case-format.mjs `within`). The copies are in engine-fix-2-refs/, unchanged. All were made with R 4.3.3
// (2024-02-29) on Ubuntu; each case's `reference` carries its own call and versions. Script and packages per file:
//   6.9.json                    refs-q190-6_9-clusterg.R       base R, metafor 4.4.0
//   26.4.json                   refs-q190-26_4-power.R         stats, pwr 1.3.0 (the two Wilson cases; its other nine are
//                               "test-run" cases of a test that does not exist, so they are not run)
//   q81-18.15.json              refs-q81-circadian.R           stats, circular 0.5.0
//   1.4-bin-rules.cases.json    refs-q88-histogram-bins.R      grDevices, stats (run with digits = I(17): verify-out/refs-patched/)
//   q88e-leverage-offset.json   refs-q88-robust-leverage.R     stats, sandwich 3.1.0 (args 8.2 "HC and clustered errors"; digits = I(17))
//   q88e-robust-se-refs.json    q88e-robust-se-refs.R          stats, sandwich (36 cases: SEs and covariance at offsets 0, 2460000 and 1e8; job engine-fix-3b)
//   11.8.json                   (qPCR; script not named in REPORT.md) stats, pcr 1.2.2, jsonlite 2.0.0
//   21.8.json                   refs-q190-21_8-blockboot.R     boot 1.3.30 (not in REPORT.md's table; Monte Carlo tolerances)
// Not used: 17.12.json (seriation) and 25.2.json (dispersion): no function under engine/ computes them (they belong to
// Emmi), and in 25.2 tlda 0.1.0 disagreed with the script's own formula on two cases; 21.8-politis-white.pending.json
// (not finished: obtain "pending"); refs-q88-survival-ties.R wrote nothing (survdiff(timefix =) fails in survival itself);
// the *.documented.json and *refusals.json files are notes, not cases. (refs-wire, 29 Nov 2026: 21.8 Politis-White, 25.2
// dispersion and the survival ties now run from cases-by-hand/.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import { check, within } from '../case-format.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createRobust } from '../../lm/robust.mjs';
import { createBlockBootstrap } from '../../resampling/blockbootstrap.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '../../..'), DIR = join(HERE, 'engine-fix-2-refs');
const dotted = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist = await loadDist();

// The two wrappers the R scripts assumed in engine/reference/call.mjs (named in their headers); wiring only.
const mean = s => { let t = 0; for (const v of s) t += v; return t / s.length; };
const lag1 = s => { const m = mean(s); let a = 0, b = 0; for (let i = 0; i < s.length; i++) { const d = s[i] - m; b += d * d; if (i) a += d * (s[i - 1] - m); } return a / b; };
const WIRED = {
  // refs-q88-robust-leverage.R: (model, data, options) => robust.vcov(lm.fit(model, data), options)
  robustVcov: (model, data, options) => createRobust({ la, dist }).vcov(createLm({ la, dist }).fit(model, data), options),
  // q88e-robust-se-refs.R (docs/jobs/engine-review-2026-11-29/verify-out-q88refs): the coefficient table with robust SEs
  robustCoefficients: (model, data, options) => createRobust({ la, dist }).coefficients(createLm({ la, dist }).fit(model, data), options),
  // refs-q190-21_8-blockboot.R: the statistic by name ("mean", "lag1": the script's stat_mean and stat_lag1), then run()
  // (the script read the interval ends as percentile.0 and percentile.1: the engine's { lower, upper } handed on as a pair)
  blockBootstrap: (o) => {
    const r = createBlockBootstrap({ dist }).run({ ...o, statistic: { mean, lag1 }[o.statistic] }), pair = v => (v ? [v.lower, v.upper] : v);
    return { ...r, percentile: pair(r.percentile), basic: pair(r.basic) };
  },
};
// Left out: case id -> reason.
const SKIP = new Map([
  // the engine refuses these values ('values_too_large') where the case expects numbers; the case is the script's own
  // formula (kind "independent code"), not a tool's answer
  ['1.4.hist.scott.1e200', 'engine refuses values_too_large; expectation is independent code'],
]);
// q88e, a predictor on a large offset (Julian day 2460000, date serial 45000, 1e8). Job engine-fix-2 left 30 of the
// first file's 44 cases as TODO (digits lost in lm/robust on the uncentred column). Job engine-fix-3b fixed that: lm.fit
// refits a far-offset column centred and robust.mjs forms its sandwich there, so 26 of them now run as ordinary cases.
// The 4 cases at offset 1e8 state their own expected outcome in their note: R's lm drops the predictor as aliased
// (tol 1e-7) and so does lm.fit's rank rule, "that is the expected outcome (cov NaN for x ...)": they assert that
// outcome here; the numbers R keeps there (the intercept-only fit) are the e8 cases of q88e-robust-se-refs.json.
const aliasedOutcome = /^Q88e\.e8\./;

const files = readdirSync(DIR).filter(f => f.endsWith('.json')).sort();
test('the eight reference files are here', () => { assert.equal(files.length, 8); });

let run = 0;
for (const f of files) {
  const file = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
  test(`${f}: the file is sound (case-format)`, () => { assert.deepEqual(check(file), []); });
  for (const c of file.cases) {
    if (c.obtain.by !== 'engine-call' || SKIP.has(c.id)) continue;
    run++;
    test(`${file.statistic.id} ${c.id}: ${c.method} against ${c.reference.tool} (${c.reference.kind})`, async () => {
      let fn = WIRED[c.obtain.fn];
      if (!(c.obtain.module === 'engine/reference/call.mjs' && fn)) {
        const mod = await import(pathToFileURL(join(ROOT, c.obtain.module)).href), api = c.obtain.load ? await mod.load() : mod;
        fn = (...a) => api[c.obtain.fn](...a);
      }
      const result = await fn(...c.obtain.args);
      if (aliasedOutcome.test(c.id)) { assert.equal(result.P.k, 1); assert.ok(Number.isNaN(result.cov[1][1]) && Number.isNaN(result.cov[0][1]) && Number.isFinite(result.cov[0][0])); return; }
      for (const e of c.expected) {
        const got = dotted(result, c.obtain.read[e.name]);
        assert.equal(within(got, e.value, e.tolerance), true, `${e.name}: Tally ${got}, ${c.reference.tool} ${e.value}, tolerance ${JSON.stringify(e.tolerance)}`);
      }
    });
  }
}
test('cases run', () => { assert.equal(run, 131); });
