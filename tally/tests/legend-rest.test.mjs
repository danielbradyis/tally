// Job legend-rest (3 Dec 2026). Daniel's legend wording ("Each dot is one subject. Bracket indicates mean and 95% CI",
// tally/docs/design/raw/2026-12-03-daniel-legend-each-dot-is-one-subject-all-jobs-running-session_01UZiJV96R5wmZ7tm95wn3NL.txt) and his yes to extend it to every
// remaining figure (tally/docs/design/raw/2026-12-03-daniel-yes-have-sonnets-change-legends-what-else-needs-to-be-done-session_01UZiJV95XmLsTFkFq2p3Fbf.txt).
// The old phrases must be gone from every family and one-pager, and each family says the new one.
// Run from tally/: node --test tests/legend-rest.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'source', 'web');
const OLD = [/Each point is one/, /[Bb]racket beside/, /the line is the/, /and the bracket its/];
const files = d => fs.readdirSync(path.join(WEB, d)).filter(f => /\.(js|json)$/.test(f)).map(f => [d + '/' + f, fs.readFileSync(path.join(WEB, d, f), 'utf8')]);

test('no old legend phrase anywhere in families or one-pagers', () => {
  for (const [name, src] of [...files('families'), ...files('one-pagers')])
    for (const re of OLD) assert.ok(!re.test(src), name + ' still has ' + re);
});

test('every dot-and-bracket family says "Each dot is one {one}" and "Bracket: {mid} and {bar}" or a named centre', () => {
  for (const f of ['onesample', 'paired', 'repeated']) {
    const src = fs.readFileSync(path.join(WEB, 'families', f + '.js'), 'utf8');
    assert.match(src, /Each dot is one \{one\}\. .*Bracket: (\{mid\} and \{bar\}|mean difference and 95% CI|ratio and 95% CI)/, f);
  }
  const p = fs.readFileSync(path.join(WEB, 'families', 'paired.js'), 'utf8');
  assert.match(p, /Bracket: Hodges-Lehmann estimate of the median shift and \{lvl\}% CI/);
  assert.match(p, /Dashed line: no difference/);
});

test('scatter and curve families say "Each dot is one {one}" and no bracket sentence', () => {
  for (const f of ['blandaltman', 'correlation', 'fourpl']) {
    const src = fs.readFileSync(path.join(WEB, 'families', f + '.js'), 'utf8');
    assert.match(src, /Each dot is one \{one\}\./, f);
    assert.ok(!/Bracket:/.test(src), f + ' has no bracket');
  }
});

test('the one-pager legends parse and say the new wording', () => {
  for (const [name, src] of files('one-pagers')) {
    const j = JSON.parse(src);
    if (!j.legend) continue;
    assert.match(j.legend, /Each dot is one /, name);
    if (/Bracket/.test(j.legend)) assert.match(j.legend, /Bracket: (mean|median) and (95% CI|quartiles)/, name);
  }
});
