// Loads the figure modules (tally/source/web/figures/) into one context, as the page will, and gives fixtures.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const tally = path.join(here, '..', '..');
export const src = path.join(tally, 'source', 'web', 'figures');
export const FILES = ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js'];

export function load() {
  const ctx = {};
  vm.createContext(ctx);
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
  return ctx.TallyFigures;
}
export const presets = JSON.parse(fs.readFileSync(path.join(src, 'presets.json'), 'utf8')).presets;
export const preset = id => presets.find(p => p.id === id);
export const rules = JSON.parse(fs.readFileSync(path.join(tally, 'docs', 'research', '2026-11-12 figures', 'journal-figure-rules.json'), 'utf8'));

/* A fixed figure and data set for golden output: two diets, ten mice each (made-up values). */
export const NOW = '2026-11-12T10:00:00Z';
export function fixtureFigure(F, presetId = 'safe-common', w) {
  const fig = F.model.newFigure({ id: 'fig1', analysis: 'a1', name: 'Cholesterol by diet', graph: 'dots', preset: preset(presetId), now: NOW, data: { result: 'r1', groups: ['chow', 'high-fat'], measure: 'cholesterol', by: null } });
  if (w) fig.size.w = w;
  return fig;
}
export const DATA = {
  yTitle: 'Cholesterol (mg/dL)', xTitle: 'Diet', desc: 'Dots are individual mice; lines are means and 95% confidence intervals.',
  groups: [
    { name: 'Chow', values: [92, 101, 98, 110, 87, 95, 104, 99, 99, 93], summary: { at: 97.8, lo: 92.94, hi: 102.66 } },
    { name: 'High fat', values: [131, 142, 128, 150, 137, 145, 139, 139, 133, 148], summary: { at: 139.2, lo: 134.6, hi: 143.8 } },
  ],
};
