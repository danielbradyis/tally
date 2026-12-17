// The figure page's parts, for every build that carries it (its own figure-page.html and Tally.html) and its tests.
// Load order: stats.js, i18n.js (tally/source/web, shared), the figure files, TALLY_ICONS, then OWN.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/* the figures module files the page needs (tally/source/web/figures/), in load order */
export const FIGURES = ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'graphs-relate.js', 'axis-break.js', 'horizontal.js', 'panel.js'];
/* the export code (figures/export.js), for PNG, SVG, PDF and Word */
export const EXPORT = ['export.js'];
/* this folder's own scripts, in load order */
export const OWN = ['format-bar.js', 'silkworm.js', 'study.js', 'graph-table.js', 'xy.js', 'page-model.js', 'looks.js', 'tabs.js', 'sheets.js', 'figure-page.js'];
/* the icons the page draws, from shared/icons/icons.json (the suite's one set; STYLE.md) */
export const ICONS = ['copy', 'paste', 'layers', 'table', 'download', 'chevron-down', 'chevron-up', 'chevron-left', 'more', 'undo', 'redo', 'warning', 'document', 'data-table', 'test', 'chart-bar', 'check', 'theme', 'delete', 'export', 'import'];
export function icons(repo) {
  const all = JSON.parse(fs.readFileSync(path.join(repo, 'shared', 'icons', 'icons.json'), 'utf8'));
  return Object.fromEntries(ICONS.filter(k => all[k]).map(k => [k, all[k]]));
}
/* Inter 4.0 (OFL-1.1, unmodified) for PNG, PDF and Word: each file zlib-compressed once, as figures/export.js
   takes it ({ deflated, length }); the page hands them over as window.TALLY_FIGURE_FONTS (base64) */
export function exportFonts(web) {
  const FACES = { regular: 'Regular', bold: 'Bold', italic: 'Italic', boldItalic: 'BoldItalic' };
  return Object.fromEntries(Object.entries(FACES).map(([k, n]) => { const raw = fs.readFileSync(path.join(web, 'figures', 'fonts', `Inter-${n}.ttf`)); return [k, { z: zlib.deflateSync(raw, { level: 9 }).toString('base64'), length: raw.length }]; }));
}
