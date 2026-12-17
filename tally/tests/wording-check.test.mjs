// Wording Check (7 Dec 2026; docs/DECISIONS.md "Tally result wording and paired figures follow four published standards"; SAMPL 2015, ASA 2019):
// no Result page of the smoke walk (tools/walk33/walk-tests.mjs, 59 cases) holds "±", a P in computer notation or "NS", "statistically significant",
// "nonsignificant", a verdict adjective (clear, strong, moderate, weak, low, high), "no sign that" or an exact P in brackets after P < 0.001
// (the exact value is in All the details). The pages are tests/wording-check-pages.json, saved from a walk by tools/walk33/wording-fixture.mjs;
// WORDING_WALK=<walk-out folder> checks a fresh walk's results.json instead.
// Run in tally/: node --test tests/wording-check.test.mjs      MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const RULES = [
  ['plus-minus sign', /±/],
  ['computer notation for a number (e-8)', /\d[eE][-−+]?\d/],
  ['an exact tiny P on a main line (× 10⁻)', /P\s*=\s*[\d.]+\s*×\s*10/],
  ['an equals sign before < or > (P = > 0.99)', /=\s*[<>]/],
  ['NS', /\bNS\b/],
  ['statistically significant', /statistically significant/i],
  ['nonsignificant', /non-?significant/i],
  ['clear / clearly', /\bclear(ly)?\b/i],
  ['strong / strongly / stronger', /\bstrong(ly|er)?\b/i],
  ['moderate', /\bmoderate(ly)?\b/i],
  ['weak', /\bweak(ly|er)?\b/i],
  ['low / high as a verdict', /(?<!Plateau at )\b(low|high)\b(?! doses?)(?!-)/],
  ['no sign that', /no sign that/i],
  ['the exact P in brackets after P < 0.001', /<\s*0\.001\s*[\[(]/],
];

/** the broken rules of one page's text, each with a little of the text around it */
export function wordingProblems(text) {
  const t = String(text).replace(/ /g, ' '), out = [];
  for (const [name, re] of RULES) { const m = re.exec(t); if (m) out.push(`${name}: "${t.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ')}"`); }
  return out;
}

const pages = () => {
  if (process.env.WORDING_WALK) return JSON.parse(fs.readFileSync(path.join(process.env.WORDING_WALK, 'results.json'), 'utf8')).map(r => ({ id: r.id, text: String((r.pageText || {}).result || '') }));
  return JSON.parse(fs.readFileSync(path.join(here, 'wording-check-pages.json'), 'utf8'));
};

test('Wording Check: the checker finds each banned wording', () => {
  for (const bad of ['mean ± SD', 'P = 2.8e-8', 'P = NS', 'was statistically significant', 'was nonsignificant', 'did not differ clearly', 'a strong effect', 'a moderate effect', 'a weak effect', 'a low value', 'a high value', 'no sign that it is met', 'P < 0.001 [0.00042]', 'P < 0.001 (0.00042)', 'P = > 0.99']) {
    assert.ok(wordingProblems(bad).length, bad);
  }
  for (const good of ['P < 0.001. Plateau at low doses and Plateau at high doses. The High-fat diet.', 'Sphericity: Mauchly W = 0.93, P = 0.75; Huynh-Feldt correction applied', 'could not be shown to differ (P = 0.12)']) {
    assert.deepEqual(wordingProblems(good), [], good);
  }
});

test('Wording Check: the 59 smoke-walk Result pages hold none of the banned wording', () => {
  const all = pages();
  assert.ok(all.length >= 59, 'every smoke-walk case has a page (' + all.length + ')');
  const bad = all.flatMap(p => wordingProblems(p.text).map(w => `${p.id}: ${w}`));
  assert.deepEqual(bad, []);
});
