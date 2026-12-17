// Job chooser-a, step 1 (1 Dec 2026): the field tree in shared/field-chooser, made from the research files, and both pages
// (Tally.html and Tally-stats.html) carrying the same copy. Run from tally/: node --test tests/field-tree.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..'), suite = path.join(tally, '..');
const DIR = path.join(suite, 'shared', 'field-chooser'), FILE = path.join(DIR, 'field-tree.json');
const tree = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const gen = await import(pathToFileURL(path.join(DIR, 'make-field-tree.mjs')).href);
const panels = tree.domains.flatMap(d => d.panels), studies = panels.flatMap(p => p.studies);
const sorted = names => names.slice().sort((a, b) => a.localeCompare(b, 'en'));
const packs = Object.fromEntries(fs.readdirSync(path.join(tally, 'tools', 'session-tester', 'packs')).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(tally, 'tools', 'session-tester', 'packs', f), 'utf8'))).map(p => [p.id, p]));

test('the committed tree is what the research files and the word lists give (rerun make-field-tree.mjs when this fails)', () => {
  assert.equal(fs.readFileSync(FILE, 'utf8').replace(/\r\n?/g, '\n'), gen.text(gen.build(suite)));
});

test('3 domains in the fixed order, 28 panels, 403 group names kept as hidden search words', () => {
  assert.deepEqual(tree.domains.map(d => [d.id, d.name, d.panels.length]), [['LS', 'Life Sciences', 9], ['PE', 'Physical Sciences and Engineering', 11], ['SH', 'Social Sciences and Humanities', 8]]);
  assert.equal(panels.length, 28);
  assert.equal(panels.reduce((n, p) => n + p.words.length, 0), 403);
  assert.equal(new Set(panels.map(p => p.id)).size, 28);
});

test('every list is alphabetical: the panels of a domain, the studies of a panel, the group names of a panel', () => {
  for (const d of tree.domains) assert.deepEqual(d.panels.map(p => p.name), sorted(d.panels.map(p => p.name)), d.name);
  for (const p of panels) { assert.deepEqual(p.studies.map(s => s.name), sorted(p.studies.map(s => s.name)), p.name); assert.deepEqual(p.words, sorted(p.words), p.name); }
});

test('no name on screen carries an ERC code (codes are ids only); no name is empty or has markup brackets (names are set as text, so an & is fine)', () => {
  const shown = [...tree.domains.map(d => d.name), ...panels.map(p => p.name), ...studies.map(s => s.name), ...panels.flatMap(p => p.words)];
  for (const n of shown) { assert.match(n, /^\S.*\S$|^\S$/, 'trimmed: ' + n); assert.doesNotMatch(n, /\b(LS|PE|SH)\d+(_\d+)?\b|[<>]/, n); }
});

test('the studies: each word list this build has is placed once, under its panel, with the name the word list gives; the others have a name of their own', () => {
  const ids = studies.map(s => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of Object.keys(packs)) { if (id === 'neutral') continue; assert.equal(ids.filter(i => i === id).length, 1, id + ' is placed once'); assert.equal(studies.find(s => s.id === id).name, packs[id].name, id); }
  for (const s of studies) { assert.match(s.id, /^[a-z][a-z0-9-]{0,39}$/, s.id); assert.ok(panels.find(p => p.studies.includes(s)).id === s.erc.split('_')[0], s.id + ' sits under its ERC panel'); }
  assert.deepEqual(sorted(ids.filter(i => !packs[i])), ['biochemistry']);
  assert.equal(panels.find(p => p.name === 'Molecules of Life').studies[0].name, 'Biochemistry');
});

test('the file is small (about 20 KB) and the tree has no field the chooser does not read', () => {
  assert.ok(fs.statSync(FILE).size < 30000, 'size ' + fs.statSync(FILE).size);
  assert.deepEqual(Object.keys(tree).sort(), ['domains', 'v']);
  for (const d of tree.domains) assert.deepEqual(Object.keys(d).sort(), ['id', 'name', 'panels']);
  for (const p of panels) assert.deepEqual(Object.keys(p).sort(), ['id', 'name', 'studies', 'words']);
  for (const s of studies) assert.deepEqual(Object.keys(s).sort(), ['erc', 'id', 'name']);
});

test('both pages carry the same copy of the tree: Tally.html (build.mjs) and Tally-stats.html (build-stats.mjs)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'field-tree-'));
  try {
    const stats = path.join(tmp, 'stats.html');
    execFileSync(process.execPath, [path.join(tally, 'build-stats.mjs'), stats], { stdio: 'ignore' });
    execFileSync(process.execPath, [path.join(tally, 'build.mjs')], { stdio: 'ignore' });
    for (const f of [stats, path.join(tally, 'Tally.html')]) {
      const page = fs.readFileSync(f, 'utf8').replace(/\r\n?/g, '\n'), at = page.indexOf('window.OSCAIL_FIELD_TREE=');
      assert.ok(at > 0, path.basename(f) + ' has the tree');
      const end = page.indexOf(';\n', at), box = { window: {} };
      vm.runInNewContext(page.slice(at, end + 1), box);
      assert.deepEqual(JSON.parse(JSON.stringify(box.window.OSCAIL_FIELD_TREE)), tree, path.basename(f));
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
