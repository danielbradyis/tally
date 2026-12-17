// Oscail icon checker. MIT, Copyright (c) 2026 Daniel Brady.
// No npm packages. Validates icon JSON files against STYLE.md and compares
// icon sets for identical or near-identical geometry.
//
// Usage:
//   node check.mjs <icons.json> [more.json ...] [--against <reference.json>]... [--live 2.5] [--quiet]
//
// The files before --against are checked strictly (STYLE.md rules) and also
// compared with each other. Files after --against are read leniently (any
// stroke attributes, <svg> wrappers, <g>, polygon, other viewBox sizes) and
// used only for the similarity comparison, e.g. Gloss's old icons.
// Exit code 1 if any strict file has errors or any icon is near-identical
// to another.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { basename } from 'node:path';

export const RULES = {
  viewBox: 24,
  live: [2.5, 21.5],
  grid: 0.5,
  dotRadius: 0.5,
  maxElements: 7,
  minSegment: 1.5,
  minCurveRadius: 1.5,
  elements: {
    path: ['d'],
    rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
    circle: ['cx', 'cy', 'r'],
    ellipse: ['cx', 'cy', 'rx', 'ry'],
    line: ['x1', 'y1', 'x2', 'y2'],
    polyline: ['points'],
  },
  name: /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/,
};

const EPS = 1e-6;
const onGrid = (v, g = RULES.grid) => Math.abs(v / g - Math.round(v / g)) < EPS;
const fmt = (v) => String(Math.round(v * 1000) / 1000);

// ---------- markup parsing ----------

// Parses inner SVG markup into [{tag, attrs, raw}]. Strict mode rejects text,
// comments, wrappers and groups; lenient mode unwraps <svg> and <g> and
// records the viewBox so coordinates can be scaled to 24.
export function parseMarkup(markup, { lenient = false } = {}) {
  const errors = [];
  const elements = [];
  let viewBox = null;
  let src = String(markup);
  if (lenient) src = src.replace(/<!--[\s\S]*?-->/g, '');
  else if (/<!--/.test(src)) errors.push('comments are not allowed');
  const tagRe = /<\s*(\/?)\s*([A-Za-z][\w:-]*)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)\s*>/g;
  let last = 0;
  let m;
  while ((m = tagRe.exec(src))) {
    const between = src.slice(last, m.index);
    if (between.trim()) {
      if (!lenient) errors.push(`text outside tags: "${between.trim().slice(0, 30)}"`);
    }
    last = tagRe.lastIndex;
    const [, closing, tagRaw, attrText] = m;
    const tag = tagRaw.toLowerCase();
    if (closing) {
      if (!lenient && !RULES.elements[tag]) errors.push(`unexpected closing tag </${tag}>`);
      continue;
    }
    const attrs = {};
    const attrRe = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let a;
    while ((a = attrRe.exec(attrText))) attrs[a[1]] = a[2] !== undefined ? a[2] : a[3];
    if (tag === 'svg' || tag === 'g' || tag === 'defs' || tag === 'title') {
      if (!lenient) { errors.push(`<${tag}> is not allowed (inner markup only)`); continue; }
      if (tag === 'svg' && attrs.viewBox) viewBox = attrs.viewBox.trim().split(/[\s,]+/).map(Number);
      if (attrs.transform) errors.push(`<${tag}> has a transform (ignored)`);
      continue;
    }
    elements.push({ tag, attrs, raw: m[0] });
  }
  const tail = src.slice(last);
  if (tail.trim() && !lenient) errors.push(`text outside tags: "${tail.trim().slice(0, 30)}"`);
  return { elements, errors, viewBox };
}

// ---------- path data ----------

const ARGC = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

// Tokenises and parses path data. Returns [{cmd, args}] in the original form.
// Throws an Error with a position on bad input.
export function parsePathData(d) {
  const s = String(d);
  const n = s.length;
  let i = 0;
  const out = [];
  const ws = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === ',';
  const skip = () => { while (i < n && ws(s[i])) i++; };
  const numRe = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;
  const num = () => {
    skip();
    const mm = numRe.exec(s.slice(i));
    if (!mm) throw new Error(`number expected at ${i} ("${s.slice(i, i + 8)}")`);
    i += mm[0].length;
    return parseFloat(mm[0]);
  };
  const flag = () => {
    skip();
    const c = s[i];
    if (c !== '0' && c !== '1') throw new Error(`arc flag (0 or 1) expected at ${i}`);
    i++;
    return c === '1' ? 1 : 0;
  };
  let cmd = null;
  skip();
  if (i < n && !/[Mm]/.test(s[i])) throw new Error('path must start with M or m');
  while (true) {
    skip();
    if (i >= n) break;
    const c = s[i];
    if (/[MLHVCSQTAZmlhvcsqtaz]/.test(c)) {
      cmd = c;
      i++;
      if (c === 'Z' || c === 'z') { out.push({ cmd: c, args: [] }); continue; }
    } else if (cmd === null || cmd === 'Z' || cmd === 'z') {
      throw new Error(`command expected at ${i} ("${s.slice(i, i + 8)}")`);
    }
    const U = cmd.toUpperCase();
    const args = [];
    for (let k = 0; k < ARGC[U]; k++) args.push(U === 'A' && (k === 3 || k === 4) ? flag() : num());
    out.push({ cmd, args });
    if (cmd === 'M') cmd = 'L';
    else if (cmd === 'm') cmd = 'l';
  }
  if (!out.length) throw new Error('empty path');
  return out;
}

// Converts parsed path data to absolute segments of type M, L, C, Q, A, Z,
// and lists every coordinate that should sit on the grid.
export function absolutise(parsed) {
  const segs = [];
  const gridVals = []; // [value, label]
  let x = 0, y = 0, sx = 0, sy = 0;
  let lastC = null, lastQ = null; // reflected control points for S and T
  for (const { cmd, args } of parsed) {
    const rel = cmd === cmd.toLowerCase();
    const U = cmd.toUpperCase();
    const ax = (v) => (rel ? x + v : v);
    const ay = (v) => (rel ? y + v : v);
    let nextC = null, nextQ = null;
    switch (U) {
      case 'M': {
        x = ax(args[0]); y = ay(args[1]); sx = x; sy = y;
        segs.push({ t: 'M', x, y });
        gridVals.push([x, 'M x'], [y, 'M y']);
        break;
      }
      case 'L': case 'H': case 'V': {
        let nx = x, ny = y;
        if (U === 'L') { nx = ax(args[0]); ny = ay(args[1]); }
        if (U === 'H') nx = rel ? x + args[0] : args[0];
        if (U === 'V') ny = rel ? y + args[0] : args[0];
        segs.push({ t: 'L', x0: x, y0: y, x: nx, y: ny });
        gridVals.push([nx, `${U} x`], [ny, `${U} y`]);
        x = nx; y = ny;
        break;
      }
      case 'C': case 'S': {
        let x1, y1, x2, y2, nx, ny;
        if (U === 'C') {
          x1 = ax(args[0]); y1 = ay(args[1]); x2 = ax(args[2]); y2 = ay(args[3]); nx = ax(args[4]); ny = ay(args[5]);
        } else {
          [x1, y1] = lastC ? [2 * x - lastC[0], 2 * y - lastC[1]] : [x, y];
          x2 = ax(args[0]); y2 = ay(args[1]); nx = ax(args[2]); ny = ay(args[3]);
        }
        segs.push({ t: 'C', x0: x, y0: y, x1, y1, x2, y2, x: nx, y: ny });
        gridVals.push([x1, `${U} x1`], [y1, `${U} y1`], [x2, `${U} x2`], [y2, `${U} y2`], [nx, `${U} x`], [ny, `${U} y`]);
        nextC = [x2, y2];
        x = nx; y = ny;
        break;
      }
      case 'Q': case 'T': {
        let x1, y1, nx, ny;
        if (U === 'Q') { x1 = ax(args[0]); y1 = ay(args[1]); nx = ax(args[2]); ny = ay(args[3]); }
        else {
          [x1, y1] = lastQ ? [2 * x - lastQ[0], 2 * y - lastQ[1]] : [x, y];
          nx = ax(args[0]); ny = ay(args[1]);
        }
        segs.push({ t: 'Q', x0: x, y0: y, x1, y1, x: nx, y: ny });
        gridVals.push([x1, `${U} x1`], [y1, `${U} y1`], [nx, `${U} x`], [ny, `${U} y`]);
        nextQ = [x1, y1];
        x = nx; y = ny;
        break;
      }
      case 'A': {
        const [rx, ry, rot, large, sweep] = args;
        const nx = ax(args[5]), ny = ay(args[6]);
        segs.push({ t: 'A', x0: x, y0: y, rx: Math.abs(rx), ry: Math.abs(ry), rot, large, sweep, x: nx, y: ny });
        gridVals.push([rx, 'A rx'], [ry, 'A ry'], [nx, 'A x'], [ny, 'A y']);
        x = nx; y = ny;
        break;
      }
      case 'Z': {
        segs.push({ t: 'Z', x0: x, y0: y, x: sx, y: sy });
        x = sx; y = sy;
        break;
      }
    }
    lastC = nextC; lastQ = nextQ;
  }
  return { segs, gridVals };
}

// ---------- elements to segments ----------

const num = (v, def = 0) => (v === undefined || v === '' ? def : Number(v));

function arcSegs(cx, cy, rx, ry) {
  return [
    { t: 'M', x: cx - rx, y: cy },
    { t: 'A', x0: cx - rx, y0: cy, rx, ry, rot: 0, large: 1, sweep: 0, x: cx + rx, y: cy },
    { t: 'A', x0: cx + rx, y0: cy, rx, ry, rot: 0, large: 1, sweep: 0, x: cx - rx, y: cy },
    { t: 'Z', x0: cx - rx, y0: cy, x: cx - rx, y: cy },
  ];
}

// Returns { segs, gridVals, kind, errors } for one element.
export function elementToSegs(el) {
  const a = el.attrs;
  const errors = [];
  const gv = (pairs) => pairs.map(([k, label]) => [num(a[k]), `${el.tag} ${label || k}`]);
  const bad = (k) => a[k] !== undefined && !Number.isFinite(Number(a[k]));
  for (const k of Object.keys(a)) if ((RULES.elements[el.tag] || []).includes(k) && k !== 'd' && k !== 'points' && bad(k)) errors.push(`${el.tag} ${k}="${a[k]}" is not a number`);
  switch (el.tag) {
    case 'path': {
      if (!a.d) return { segs: [], gridVals: [], kind: 'path', errors: ['path without d'] };
      try {
        const { segs, gridVals } = absolutise(parsePathData(a.d));
        return { segs, gridVals, kind: 'path', errors };
      } catch (e) {
        return { segs: [], gridVals: [], kind: 'path', errors: [`path d does not parse: ${e.message}`] };
      }
    }
    case 'line': {
      const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((k) => num(a[k]));
      return { segs: [{ t: 'M', x: x1, y: y1 }, { t: 'L', x0: x1, y0: y1, x: x2, y: y2 }], gridVals: gv([['x1'], ['y1'], ['x2'], ['y2']]), kind: 'line', errors };
    }
    case 'polyline': case 'polygon': {
      const vals = String(a.points || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
      if (vals.length < 4 || vals.length % 2 || vals.some((v) => !Number.isFinite(v))) {
        return { segs: [], gridVals: [], kind: el.tag, errors: [`${el.tag} points do not parse`] };
      }
      const segs = [{ t: 'M', x: vals[0], y: vals[1] }];
      const gridVals = [];
      for (let k = 0; k < vals.length; k += 2) {
        gridVals.push([vals[k], `${el.tag} x`], [vals[k + 1], `${el.tag} y`]);
        if (k) segs.push({ t: 'L', x0: vals[k - 2], y0: vals[k - 1], x: vals[k], y: vals[k + 1] });
      }
      if (el.tag === 'polygon') segs.push({ t: 'Z', x0: vals.at(-2), y0: vals.at(-1), x: vals[0], y: vals[1] });
      return { segs, gridVals, kind: el.tag, errors };
    }
    case 'circle': {
      const cx = num(a.cx), cy = num(a.cy), r = num(a.r);
      if (!(r > 0)) errors.push('circle needs r > 0');
      return { segs: r > 0 ? arcSegs(cx, cy, r, r) : [], gridVals: gv([['cx'], ['cy'], ['r']]), kind: 'circle', r, errors };
    }
    case 'ellipse': {
      const cx = num(a.cx), cy = num(a.cy), rx = num(a.rx), ry = num(a.ry);
      if (!(rx > 0 && ry > 0)) errors.push('ellipse needs rx and ry > 0');
      return { segs: rx > 0 && ry > 0 ? arcSegs(cx, cy, rx, ry) : [], gridVals: gv([['cx'], ['cy'], ['rx'], ['ry']]), kind: 'ellipse', errors };
    }
    case 'rect': {
      const x = num(a.x), y = num(a.y), w = num(a.width), h = num(a.height);
      let rx = a.rx !== undefined ? num(a.rx) : a.ry !== undefined ? num(a.ry) : 0;
      let ry = a.ry !== undefined ? num(a.ry) : rx;
      rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
      if (!(w > 0 && h > 0)) errors.push('rect needs width and height > 0');
      const segs = [];
      if (rx > 0 && ry > 0) {
        const A = (x0, y0, x1, y1) => ({ t: 'A', x0, y0, rx, ry, rot: 0, large: 0, sweep: 1, x: x1, y: y1 });
        const L = (x0, y0, x1, y1) => ({ t: 'L', x0, y0, x: x1, y: y1 });
        segs.push({ t: 'M', x: x + rx, y }, L(x + rx, y, x + w - rx, y), A(x + w - rx, y, x + w, y + ry),
          L(x + w, y + ry, x + w, y + h - ry), A(x + w, y + h - ry, x + w - rx, y + h),
          L(x + w - rx, y + h, x + rx, y + h), A(x + rx, y + h, x, y + h - ry),
          L(x, y + h - ry, x, y + ry), A(x, y + ry, x + rx, y), { t: 'Z', x0: x + rx, y0: y, x: x + rx, y });
      } else {
        segs.push({ t: 'M', x, y }, { t: 'L', x0: x, y0: y, x: x + w, y }, { t: 'L', x0: x + w, y0: y, x: x + w, y: y + h },
          { t: 'L', x0: x + w, y0: y + h, x, y: y + h }, { t: 'Z', x0: x, y0: y + h, x, y });
      }
      return { segs, gridVals: gv([['x'], ['y'], ['width'], ['height'], ['rx'], ['ry']].filter(([k]) => a[k] !== undefined)), kind: 'rect', errors };
    }
    default:
      return { segs: [], gridVals: [], kind: el.tag, errors: [`<${el.tag}> is not supported`] };
  }
}

// ---------- sampling ----------

// Centre parameterisation of an SVG arc (SVG spec, appendix F.6.5).
function arcCentre(s) {
  let { x0, y0, rx, ry, rot, large, sweep, x, y } = s;
  if (rx === 0 || ry === 0 || (x0 === x && y0 === y)) return null;
  const phi = (rot * Math.PI) / 180;
  const cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (x0 - x) / 2, dy = (y0 - y) / 2;
  const x1p = cos * dx + sin * dy, y1p = -sin * dx + cos * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const sign = large === sweep ? -1 : 1;
  const numr = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const co = sign * Math.sqrt(Math.max(0, numr / den));
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x0 + x) / 2;
  const cy = sin * cxp + cos * cyp + (y0 + y) / 2;
  const ang = (ux, uy, vx, vy) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  return { cx, cy, rx, ry, cos, sin, t1, dt };
}

// Samples segments into points roughly `step` units apart.
export function sampleSegs(segs, step = 0.25) {
  const pts = [];
  const push = (px, py) => pts.push([px, py]);
  for (const s of segs) {
    if (s.t === 'M') { push(s.x, s.y); continue; }
    if (s.t === 'L' || s.t === 'Z') {
      const len = Math.hypot(s.x - s.x0, s.y - s.y0);
      const k = Math.max(1, Math.ceil(len / step));
      for (let j = 1; j <= k; j++) push(s.x0 + ((s.x - s.x0) * j) / k, s.y0 + ((s.y - s.y0) * j) / k);
    } else if (s.t === 'C' || s.t === 'Q') {
      const P = s.t === 'C'
        ? (t) => {
          const u = 1 - t;
          return [u * u * u * s.x0 + 3 * u * u * t * s.x1 + 3 * u * t * t * s.x2 + t * t * t * s.x,
            u * u * u * s.y0 + 3 * u * u * t * s.y1 + 3 * u * t * t * s.y2 + t * t * t * s.y];
        }
        : (t) => {
          const u = 1 - t;
          return [u * u * s.x0 + 2 * u * t * s.x1 + t * t * s.x, u * u * s.y0 + 2 * u * t * s.y1 + t * t * s.y];
        };
      // estimate length from the control polygon
      const poly = s.t === 'C'
        ? Math.hypot(s.x1 - s.x0, s.y1 - s.y0) + Math.hypot(s.x2 - s.x1, s.y2 - s.y1) + Math.hypot(s.x - s.x2, s.y - s.y2)
        : Math.hypot(s.x1 - s.x0, s.y1 - s.y0) + Math.hypot(s.x - s.x1, s.y - s.y1);
      const k = Math.max(4, Math.ceil(poly / step));
      for (let j = 1; j <= k; j++) push(...P(j / k));
    } else if (s.t === 'A') {
      const c = arcCentre(s);
      if (!c) { push(s.x, s.y); continue; }
      const len = Math.abs(c.dt) * Math.max(c.rx, c.ry);
      const k = Math.max(4, Math.ceil(len / step));
      for (let j = 1; j <= k; j++) {
        const t = c.t1 + (c.dt * j) / k;
        const ex = c.rx * Math.cos(t), ey = c.ry * Math.sin(t);
        push(c.cos * ex - c.sin * ey + c.cx, c.sin * ex + c.cos * ey + c.cy);
      }
    }
  }
  return pts;
}

// ---------- validation ----------

function segLength(s) {
  if (s.t === 'M') return 0;
  return sampleSegs([{ t: 'M', x: s.x0, y: s.y0 }, s], 0.1).reduce((acc, p, i, arr) => (i ? acc + Math.hypot(p[0] - arr[i - 1][0], p[1] - arr[i - 1][1]) : 0), 0);
}

// Validates one icon (strict). Returns { name, errors: [], warnings: [] }.
export function validateIcon(name, markup, opts = {}) {
  const live = opts.live || RULES.live;
  const errors = [];
  const warnings = [];
  if (!RULES.name.test(name)) errors.push(`name "${name}" is not kebab-case`);
  if (typeof markup !== 'string' || !markup.trim()) { errors.push('empty markup'); return { name, errors, warnings }; }
  const { elements, errors: perr } = parseMarkup(markup);
  errors.push(...perr);
  if (!elements.length) errors.push('no elements');
  if (elements.length > RULES.maxElements) warnings.push(`${elements.length} elements (STYLE.md suggests at most ${RULES.maxElements})`);
  let dots = 0;
  const outside = new Set();
  const offGrid = new Set();
  elements.forEach((el, idx) => {
    const where = `#${idx + 1} <${el.tag}>`;
    const allowed = RULES.elements[el.tag];
    if (!allowed) { errors.push(`${where}: element not allowed`); return; }
    for (const k of Object.keys(el.attrs)) if (!allowed.includes(k)) errors.push(`${where}: attribute "${k}" not allowed`);
    if (!/\/\s*>$/.test(el.raw)) warnings.push(`${where}: use a self-closing tag`);
    const r = elementToSegs(el);
    for (const e of r.errors) errors.push(`${where}: ${e}`);
    for (const [v, label] of r.gridVals) if (!onGrid(v)) offGrid.add(`${where} ${label}=${fmt(v)}`);
    if (el.tag === 'circle') {
      if (r.r < 1) {
        if (Math.abs(r.r - RULES.dotRadius) > EPS) errors.push(`${where}: a dot must be r="${RULES.dotRadius}" (found ${fmt(r.r)})`);
        else dots++;
      } else if (r.r < RULES.minCurveRadius) warnings.push(`${where}: radius ${fmt(r.r)} is neither a dot nor a readable ring`);
    }
    for (const s of r.segs) {
      if (s.t === 'A' && el.tag === 'path') {
        if (s.rot !== 0) errors.push(`${where}: arc x-axis rotation must be 0`);
        if (Math.min(s.rx, s.ry) < RULES.minCurveRadius - EPS) warnings.push(`${where}: arc radius ${fmt(Math.min(s.rx, s.ry))} under ${RULES.minCurveRadius}`);
      }
    }
    // stroke length per sub-path (a short piece that continues a longer stroke is fine)
    let run = null;
    const flush = () => {
      if (run === null) return;
      if (run < EPS) warnings.push(`${where}: zero-length stroke (use a circle r="0.5" for a dot)`);
      else if (run < RULES.minSegment - EPS) warnings.push(`${where}: stroke only ${fmt(run)} long (minimum ${RULES.minSegment})`);
    };
    if (el.tag === 'path' || el.tag === 'line' || el.tag === 'polyline') {
      for (const s of r.segs) {
        if (s.t === 'M') { flush(); run = 0; } else run += segLength(s);
      }
      flush();
    }
    for (const [px, py] of sampleSegs(r.segs, 0.25)) {
      if (px < live[0] - 1e-3 || px > live[1] + 1e-3 || py < live[0] - 1e-3 || py > live[1] + 1e-3) {
        outside.add(`${where} reaches ${fmt(px)},${fmt(py)}`);
        break;
      }
    }
  });
  for (const o of outside) errors.push(`outside live area ${live[0]} to ${live[1]}: ${o}`);
  if (offGrid.size) errors.push(`off the ${RULES.grid} grid: ${[...offGrid].slice(0, 6).join('; ')}${offGrid.size > 6 ? ` (+${offGrid.size - 6} more)` : ''}`);
  if (dots > 3 && !/^(more|chart-scatter)$/.test(name)) warnings.push(`${dots} dots (STYLE.md allows 3)`);
  return { name, errors, warnings };
}

export function validateSet(set, opts = {}) {
  return Object.entries(set).map(([name, markup]) => validateIcon(name, markup, opts));
}

// ---------- normalising and comparing ----------

// Normalises an icon to a canonical form:
//   canon: sorted list of absolute segment strings (exact identity check)
//   points: geometry sampled every 0.25 units, scaled to a 24 viewBox
//   centred: the same points moved and scaled so the bounding box is centred
//            on 12,12 with its longer side 16 (catches moved or scaled copies)
export function normaliseIcon(markup, { lenient = true } = {}) {
  const { elements, viewBox } = parseMarkup(markup, { lenient });
  let sx = 1, ox = 0, oy = 0;
  if (viewBox && viewBox.length === 4 && viewBox[2] > 0) {
    ox = viewBox[0]; oy = viewBox[1];
    sx = RULES.viewBox / Math.max(viewBox[2], viewBox[3]);
  }
  const canon = [];
  let points = [];
  for (const el of elements) {
    if (lenient && !RULES.elements[el.tag] && el.tag !== 'polygon') continue;
    const { segs } = elementToSegs(el);
    if (!segs.length) continue;
    const T = (v, o) => (v - o) * sx;
    const ts = segs.map((s) => {
      const o = { ...s };
      for (const k of ['x', 'x0', 'x1', 'x2']) if (o[k] !== undefined) o[k] = T(o[k], ox);
      for (const k of ['y', 'y0', 'y1', 'y2']) if (o[k] !== undefined) o[k] = T(o[k], oy);
      if (o.rx !== undefined) { o.rx *= sx; o.ry *= sx; }
      return o;
    });
    const r2 = (v) => (Math.round(v * 100) / 100).toString();
    canon.push(ts.map((s) => {
      switch (s.t) {
        case 'M': return `M${r2(s.x)},${r2(s.y)}`;
        case 'L': return `L${r2(s.x)},${r2(s.y)}`;
        case 'Z': return 'Z';
        case 'C': return `C${[s.x1, s.y1, s.x2, s.y2, s.x, s.y].map(r2).join(',')}`;
        case 'Q': return `Q${[s.x1, s.y1, s.x, s.y].map(r2).join(',')}`;
        case 'A': return `A${[s.rx, s.ry].map(r2).join(',')},${s.rot},${s.large},${s.sweep},${r2(s.x)},${r2(s.y)}`;
        default: return '';
      }
    }).join(''));
    points = points.concat(sampleSegs(ts, 0.25));
  }
  canon.sort();
  let centred = points;
  if (points.length) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of points) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    const size = Math.max(maxX - minX, maxY - minY) || 1;
    const k = 16 / size, cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    centred = points.map(([x, y]) => [12 + (x - cx) * k, 12 + (y - cy) * k]);
  }
  return { canon, points, centred, size: bboxSize(points) };
}

function bboxSize(points) {
  if (!points.length) return 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of points) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  return Math.max(maxX - minX, maxY - minY);
}

const CAP = 3; // distances beyond this count as CAP

function bucket(points) {
  const map = new Map();
  for (const p of points) {
    const key = `${Math.floor(p[0])},${Math.floor(p[1])}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(p);
  }
  return map;
}

function nearest(map, [x, y]) {
  let best = CAP;
  const gx = Math.floor(x), gy = Math.floor(y);
  for (let dx = -CAP; dx <= CAP; dx++) {
    for (let dy = -CAP; dy <= CAP; dy++) {
      const list = map.get(`${gx + dx},${gy + dy}`);
      if (!list) continue;
      for (const q of list) {
        const d = Math.hypot(q[0] - x, q[1] - y);
        if (d < best) best = d;
      }
    }
  }
  return best;
}

function chamfer(A, B) {
  if (!A.length || !B.length) return { mean: CAP, p90: CAP };
  const mb = bucket(B), ma = bucket(A);
  const da = A.map((p) => nearest(mb, p));
  const db = B.map((p) => nearest(ma, p));
  const mean = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length;
  const p90 = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length * 0.9)] ?? CAP; };
  return { mean: (mean(da) + mean(db)) / 2, p90: Math.max(p90(da), p90(db)) };
}

// Compares two normalised icons. Distances in viewBox units.
//   identical: the canonical segment lists match exactly
//   near: mean distance under 0.35 and 90th percentile under 0.8 (absolute or centred)
//   similar: mean distance under 0.8 (worth a look by eye)
export function compareIcons(na, nb) {
  const identical = na.canon.length > 0 && na.canon.join('|') === nb.canon.join('|');
  const abs = chamfer(na.points, nb.points);
  // centred matching only for copies moved or scaled by up to 25 per cent
  const ratio = na.size && nb.size ? Math.max(na.size, nb.size) / Math.min(na.size, nb.size) : Infinity;
  const cen = ratio <= 1.25 ? chamfer(na.centred, nb.centred) : { mean: CAP, p90: CAP };
  const best = abs.mean <= cen.mean ? { ...abs, mode: 'absolute' } : { ...cen, mode: 'centred' };
  const near = identical || (best.mean < 0.35 && best.p90 < 0.8);
  const similar = near || best.mean < 0.8;
  return { identical, near, similar, mean: best.mean, p90: best.p90, mode: best.mode };
}

// Compares every icon in setA with every icon in setB (or with the rest of
// setA when setB is omitted). Returns matches sorted by distance.
export function compareSets(setA, setB = null, { lenientB = true } = {}) {
  const na = Object.entries(setA).map(([n, m]) => [n, normaliseIcon(m, { lenient: true })]);
  const nb = setB ? Object.entries(setB).map(([n, m]) => [n, normaliseIcon(m, { lenient: lenientB })]) : na;
  const out = [];
  na.forEach(([an, a], i) => {
    nb.forEach(([bn, b], j) => {
      if (!setB && j <= i) return;
      const c = compareIcons(a, b);
      if (c.similar) out.push({ a: an, b: bn, ...c });
    });
  });
  return out.sort((x, y) => x.mean - y.mean);
}

// ---------- loading ----------

// Accepts {name: markup}, {name: {svg|markup|body|inner|path: markup}},
// {icons: {...}} or [{name, svg|markup|body}].
export function loadSet(file) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const pick = (v) => (typeof v === 'string' ? v : v && (v.svg || v.markup || v.body || v.inner || v.path || v.d && `<path d="${v.d}"/>`));
  const src = data && data.icons && typeof data.icons === 'object' ? data.icons : data;
  const set = {};
  if (Array.isArray(src)) { for (const it of src) if (it && it.name) set[it.name] = pick(it); }
  else for (const [k, v] of Object.entries(src)) { const m = pick(v); if (typeof m === 'string') set[k] = m; }
  return set;
}

// ---------- command line ----------

function main(argv) {
  const strict = [];
  const refs = [];
  let live = RULES.live;
  let quiet = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--against') refs.push(argv[++i]);
    else if (a === '--live') { const p = Number(argv[++i]); live = [p, RULES.viewBox - p]; }
    else if (a === '--quiet') quiet = true;
    else if (a === '--help' || a === '-h') { console.log('node check.mjs <icons.json>... [--against <ref.json>]... [--live 2.5] [--quiet]'); return 0; }
    else strict.push(a);
  }
  if (!strict.length && !refs.length) { console.log('node check.mjs <icons.json>... [--against <ref.json>]... [--live 2.5] [--quiet]'); return 2; }
  let failed = false;
  const all = {};
  const origin = {};
  for (const f of strict) {
    const set = loadSet(f);
    const results = validateSet(set, { live });
    const nErr = results.reduce((s, r) => s + r.errors.length, 0);
    const nWarn = results.reduce((s, r) => s + r.warnings.length, 0);
    console.log(`\n== ${basename(f)}: ${results.length} icons, ${nErr} errors, ${nWarn} warnings`);
    for (const r of results) {
      if (!r.errors.length && (quiet || !r.warnings.length)) continue;
      console.log(`  ${r.name}`);
      for (const e of r.errors) console.log(`    ERROR   ${e}`);
      if (!quiet) for (const w of r.warnings) console.log(`    warning ${w}`);
    }
    if (nErr) failed = true;
    for (const [k, v] of Object.entries(set)) {
      if (all[k] !== undefined) { console.log(`  ERROR   duplicate name "${k}" (also in ${origin[k]})`); failed = true; }
      all[k] = v; origin[k] = basename(f);
    }
  }
  const show = (m, label) => {
    const tag = m.identical ? 'IDENTICAL' : m.near ? 'NEAR' : 'similar';
    console.log(`  ${tag.padEnd(9)} ${m.a} ~ ${label}${m.b}  (mean ${m.mean.toFixed(2)}, p90 ${m.p90.toFixed(2)}, ${m.mode})`);
  };
  if (Object.keys(all).length > 1) {
    const ms = compareSets(all);
    console.log(`\n== within the checked icons: ${ms.filter((m) => m.near).length} near-identical, ${ms.filter((m) => !m.near).length} similar`);
    for (const m of ms) show(m, '');
    if (ms.some((m) => m.near)) failed = true;
  }
  for (const f of refs) {
    const ref = loadSet(f);
    const ms = compareSets(all, ref);
    console.log(`\n== against ${basename(f)} (${Object.keys(ref).length} icons): ${ms.filter((m) => m.near).length} near-identical, ${ms.filter((m) => !m.near).length} similar`);
    for (const m of ms) show(m, `${basename(f)}:`);
    if (ms.some((m) => m.near)) failed = true;
  }
  console.log(failed ? '\nResult: FAIL' : '\nResult: pass');
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
