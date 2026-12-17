// Bonett's (2006) test and interval for a ratio of two variances (engine two_variances, shown by Descriptives' "Compare spread")
// against an independent reference written from the paper with SciPy's parts (tests/descriptives/make_bonett_refs.py ->
// tests/descriptives/bonett-refs.json): two-sided P, one-sided P both ways, the 95% interval and the pooled kurtosis, in four
// cases (equal n, unequal n with heavy tails, skewed, the smallest n of 5 and 6). Daniel's live test, 8 Dec 2026: verified here,
// so the pages no longer label it "not yet checked against other software".
// Run from tally/: node --test tests/bonett.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const { load } = await import(pathToFileURL(path.join(here, '..', 'engine', 'results', 'index.mjs')).href);
const E = await load();
const R = JSON.parse(fs.readFileSync(path.join(here, 'descriptives', 'bonett-refs.json'), 'utf8'));
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);

for (const [name, c] of Object.entries(R.cases)) {
  test(`Bonett, ${name}: P, interval and kurtosis equal the SciPy reference`, () => {
    const r = E.two_variances({ x: c.x, y: c.y });
    assert.equal(r.ok, true);
    close(r.ratio, c.ratio, 'ratio'); close(r.bonett.p, c.p, 'two-sided P'); close(r.bonett.se, c.se, 'se');
    close(r.bonett.pooledKurtosis, c.pooledKurtosis, 'pooled kurtosis');
    close(r.bonett.ci[0], c.ci[0], 'CI low'); close(r.bonett.ci[1], c.ci[1], 'CI high');
    close(E.two_variances({ x: c.x, y: c.y }, { alternative: 'greater' }).bonett.p, c.pGreater, 'P greater');
    close(E.two_variances({ x: c.x, y: c.y }, { alternative: 'less' }).bonett.p, c.pLess, 'P less');
  });
}
