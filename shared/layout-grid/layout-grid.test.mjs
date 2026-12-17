// Unit tests for Oscail Office shared/layout-grid/layout-grid.js
// Run from repo root: node --test shared/layout-grid/layout-grid.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('./layout-grid.js');

const GROUPS = [
  { id: 'ctrl', name: 'Control', colour: '#2563eb' },
  { id: 'drug', name: 'Drug', colour: '#d97706' },
];

test('presets create valid shelf and plate geometries', () => {
  const shelf = G.preset('shelf', { groups: GROUPS });
  assert.equal(shelf.layers, 3);
  assert.equal(shelf.rows, 3);
  assert.equal(shelf.cols, 4);
  assert.deepEqual(shelf.layerNames, ['Shelf 1', 'Shelf 2', 'Shelf 3']);
  assert.equal(G.cellLabel(0, 0, shelf.rowStyle), 'R1C1');

  const p96 = G.preset('plate96', { groups: GROUPS });
  assert.equal(p96.layers, 1);
  assert.equal(p96.rows, 8);
  assert.equal(p96.cols, 12);
  assert.equal(G.cellLabel(0, 0, p96.rowStyle), 'A1');
  assert.equal(G.cellLabel(7, 11, p96.rowStyle), 'H12');
});

test('isEdge identifies outer rim vs interior positions accurately', () => {
  assert.equal(G.isEdge(0, 0, 4, 6), true);
  assert.equal(G.isEdge(3, 5, 4, 6), true);
  assert.equal(G.isEdge(1, 0, 4, 6), true);
  assert.equal(G.isEdge(1, 1, 4, 6), false);
  assert.equal(G.isEdge(2, 4, 4, 6), false);
  // 2x4 grid has no interior cells: every cell is on an edge
  assert.equal(G.isEdge(1, 2, 2, 4), true);
});

test('analyse detects shelf confounding (all Control on Shelf 1, all Drug on Shelf 2)', () => {
  let s = G.preset('shelf', { layers: 2, rows: 2, cols: 3, groups: GROUPS });
  s = G.setCells(s, ['0,0,0', '0,0,1', '0,1,0'], { group: 'ctrl', unit: 'Cage 1', subunits: 4 });
  s = G.setCells(s, ['1,0,0', '1,0,1', '1,1,0'], { group: 'drug', unit: 'Cage 2', subunits: 4 });
  const r = G.analyse(s);
  assert.equal(r.shelfConfounded, true);
  assert.equal(r.sharedLayers, 0);
  assert.equal(r.totalAssigned, 6);
  assert.equal(r.totalSubunits, 24);
  assert.equal(r.nestedUnits.ctrl, 1);
  assert.equal(r.nestedUnits.drug, 1);
});

test('analyse detects edge imbalance when one group sits on edges and the other in the interior', () => {
  let s = G.preset('shelf', { layers: 1, rows: 4, cols: 4, groups: GROUPS });
  s = G.setCells(s, ['0,0,0', '0,0,1', '0,0,2', '0,0,3'], { group: 'ctrl' }); // 100% edge
  s = G.setCells(s, ['0,1,1', '0,1,2', '0,2,1', '0,2,2'], { group: 'drug' }); // 0% edge
  const r = G.analyse(s);
  assert.equal(r.shelfConfounded, false);
  assert.equal(r.edgeImbalance, true);
  assert.equal(r.edgeShareByGroup.ctrl, 1);
  assert.equal(r.edgeShareByGroup.drug, 0);
});

test('randomise produces deterministic, shelf-balanced, edge-balanced layouts', () => {
  const base = G.preset('shelf', { layers: 3, rows: 4, cols: 4, groups: GROUPS });
  const r1 = G.randomise(base, { seed: 42, balanceEdges: true });
  const r2 = G.randomise(base, { seed: 42, balanceEdges: true });
  assert.deepEqual(r1.cells, r2.cells, 'same seed produces identical layout');

  const rep = G.analyse(r1);
  assert.equal(rep.totalAssigned, 48);
  assert.equal(rep.shelfConfounded, false);
  assert.equal(rep.sharedLayers, 3);
  assert.equal(rep.edgeImbalance, false);
  assert.equal(rep.countsByGroup.ctrl, 24);
  assert.equal(rep.countsByGroup.drug, 24);
});

test('toSvg exports valid SVG and escapes hostile group/unit text (XSS-safe)', () => {
  let s = G.preset('plate6', {
    groups: [{ id: 'x', name: '<script>alert(1)</script>', colour: '#2563eb' }],
  });
  s = G.setCells(s, ['0,0,0'], { group: 'x', unit: 'A&B<"1">' });
  const svg = G.toSvg(s, { showEdges: true });
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.endsWith('</svg>'));
  assert.ok(!svg.includes('<script>'), 'raw script tag must be escaped');
  assert.ok(svg.includes('&lt;script&gt;'), 'escaped text preserved');
  assert.ok(svg.includes('stroke-dasharray'), 'edge dashes drawn when showEdges is true');
});

test('words() exposes all translatable English strings', () => {
  const ws = G.words();
  assert.ok(Array.isArray(ws) && ws.length >= 8);
  assert.ok(ws.includes('Randomise'));
  assert.ok(ws.includes('Show edges'));
});
