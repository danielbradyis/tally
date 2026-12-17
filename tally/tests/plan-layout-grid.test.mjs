// Tests for wiring shared/layout-grid into Tally's Experimental Design Plan screen (plan.js, plan-seal.js, build.mjs).
// Run from tally/: node --test tests/plan-layout-grid.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tally = path.join(here, '..');
const suite = path.join(tally, '..');

function loadPlanEnv() {
  const ctx = vm.createContext({ console, Math, Date, JSON, Object, Array, Set, Map, Number, String, Boolean, RegExp, Error, Promise });
  ctx.globalThis = ctx;
  ctx.UI = { el: (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(Infinity).filter(Boolean) }) };
  ctx.TallyIcons = { svg: () => '<svg></svg>' };
  const files = [
    path.join(tally, 'source', 'web', 'i18n.js'),
    path.join(tally, 'tools', 'session-tester', 'choice.js'),
    path.join(tally, 'source', 'web', 'families', 'registry.js'),
    path.join(tally, 'source', 'web', 'families', 'independent.js'),
    path.join(suite, 'shared', 'layout-grid', 'layout-grid.js'),
    path.join(tally, 'source', 'web', 'plan.js'),
    path.join(tally, 'source', 'web', 'plan-seal.js'),
  ];
  for (const f of files) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  return ctx;
}

const baseProject = () => ({
  id: 'p1',
  name: 'Diet study',
  title: 'Diet study',
  plan: {
    answers: {
      org: 'silkworm',
      measure: 'Weight',
      unit: 'g',
      smallest: '0.5',
      groups: ['Leaf', 'Blend'],
      share: 'no',
      n: '6',
    },
    sealed: null,
  },
});

test('empty or cleared layout leaves answers.layout absent and preserves sealed record items identically', () => {
  const ctx = loadPlanEnv();
  const { TallyPlan: PL, TallyPlanSeal: PS, OscailLayoutGrid: LG } = ctx;
  const p = baseProject();

  assert.equal(PL.layoutOf(p.plan.answers), null);
  assert.equal(PL.layoutSummary(p.plan.answers), '');
  const itemsBefore = PS.items(p);
  assert.ok(!itemsBefore.some(([k]) => k === 'Experimental layout'));

  // Saving a layout with zero assigned cells must remove answers.layout so fingerprints stay unchanged
  const empty = LG.preset('shelf', { groups: PL.layoutGroups(p.plan.answers) });
  PL.setLayout(p.plan.answers, empty);
  assert.equal('layout' in p.plan.answers, false);

  const rec = PS.recordOf(p, PS.items(p), 0);
  assert.equal('layout' in rec.answers, false);
  assert.deepEqual(PS.items(p), itemsBefore);
});

test('assigned layout saves into plan.answers, flags shelf confounding, and seals cleanly when balanced', () => {
  const ctx = loadPlanEnv();
  const { TallyPlan: PL, TallyPlanSeal: PS, OscailLayoutGrid: LG } = ctx;
  const p = baseProject();
  const groups = PL.layoutGroups(p.plan.answers);
  assert.deepEqual(JSON.parse(JSON.stringify(groups)), [{ id: 'Leaf', name: 'Leaf' }, { id: 'Blend', name: 'Blend' }]);

  // 1. Confounded layout: Leaf only on Shelf 1, Blend only on Shelf 2
  let confounded = LG.preset('shelf', { layers: 2, rows: 3, cols: 4, groups });
  confounded = LG.setCells(confounded, ['0,0,0', '0,0,1', '0,1,0'], { group: 'Leaf' });
  confounded = LG.setCells(confounded, ['1,0,0', '1,0,1', '1,1,0'], { group: 'Blend' });
  PL.setLayout(p.plan.answers, confounded);
  assert.ok(p.plan.answers.layout);
  const warnSummary = PL.layoutSummary(p.plan.answers);
  assert.match(warnSummary, /2 shelves \(3 × 4\), 6 positions assigned \(Leaf 3, Blend 3\)/);
  assert.match(warnSummary, /separate shelves, so shelf differences cannot be separated from group differences/);
  assert.doesNotMatch(warnSummary, /confound|imbalance/i);

  // 1b. Partial shelf sharing: Shelf 1 has both groups, Shelf 2 has only Leaf -> must NOT claim every shelf holds all groups
  let partial = LG.preset('shelf', { layers: 2, rows: 3, cols: 4, groups });
  partial = LG.setCells(partial, ['0,0,0', '1,0,0'], { group: 'Leaf' });
  partial = LG.setCells(partial, ['0,0,1'], { group: 'Blend' });
  PL.setLayout(p.plan.answers, partial);
  const partialSummary = PL.layoutSummary(p.plan.answers);
  assert.match(partialSummary, /Some shelves do not hold every group\./);
  assert.doesNotMatch(partialSummary, /Every active shelf holds all groups/);

  // 2. Balanced randomised layout across shelves
  const balanced = LG.randomise(confounded, { seed: 42 });
  PL.setLayout(p.plan.answers, balanced);
  const okSummary = PL.layoutSummary(p.plan.answers);
  assert.match(okSummary, /2 shelves \(3 × 4\), 24 positions assigned \(Leaf 12, Blend 12\)/);
  assert.match(okSummary, /Every active shelf holds all groups\./);
  assert.doesNotMatch(okSummary, /separate shelves/);

  // 3. Sealed plan items & record include the experimental layout and SVG export draws all shelves once
  const items = PS.items(p);
  const layRow = items.find(([k]) => k === 'Experimental layout');
  assert.ok(layRow, 'Experimental layout row present in sealed items');
  assert.equal(layRow[1], okSummary);

  const rec = PS.recordOf(p, items, 0);
  assert.equal(rec.plan['Experimental layout'], okSummary);
  assert.equal(Object.keys(rec.answers.layout.cells).length, 24);
  const svg = LG.toSvg(rec.answers.layout);
  assert.match(svg, /^<svg\b/);
  assert.equal((svg.match(/Shelf 1/g) || []).length, 1, 'Shelf 1 appears once in SVG');
  assert.equal((svg.match(/Shelf 2/g) || []).length, 1, 'Shelf 2 appears once in SVG');

  // 4. Clearing layout removes it again
  PL.setLayout(p.plan.answers, null);
  assert.equal('layout' in p.plan.answers, false);
  assert.equal(PL.layoutSummary(p.plan.answers), '');
});

test('plan.js mounts the interactive OscailLayoutGrid widget and sealedPage renders one SVG container', () => {
  const planSrc = fs.readFileSync(path.join(tally, 'source', 'web', 'plan.js'), 'utf8');
  assert.match(planSrc, /G\.create\(\{\s*state:\s*cur,\s*tr,\s*onChange:\s*persist\s*\}\)/);
  assert.match(planSrc, /mount\.replaceChildren\(widget\.el\)/);
  assert.doesNotMatch(planSrc, /tr\([^)]*(confound|edge imbalance)/i);

  const sealSrc = fs.readFileSync(path.join(tally, 'source', 'web', 'plan-seal.js'), 'utf8');
  assert.match(sealSrc, /root\.OscailLayoutGrid\.toSvg\(layState\)/);
  assert.doesNotMatch(sealSrc, /Array\.from\(\{\s*length:\s*layState\.layers/);

  const pkg = JSON.parse(fs.readFileSync(path.join(tally, 'package.json'), 'utf8'));
  assert.match(pkg.scripts.test, /layout-grid\.test\.mjs/);
  assert.match(pkg.scripts.test, /plan-layout-grid\.test\.mjs/);
});

test('build.mjs bundles shared/layout-grid JS and CSS into Tally.html', () => {
  const buildSrc = fs.readFileSync(path.join(tally, 'build.mjs'), 'utf8');
  assert.match(buildSrc, /'shared', 'layout-grid', 'layout-grid\.css'/);
  assert.match(buildSrc, /'layout-grid\.js': join\(suite, 'shared', 'layout-grid', 'layout-grid\.js'\)/);
  assert.match(buildSrc, /'layout-grid\.js'/);
});
