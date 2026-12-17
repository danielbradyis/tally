/* Tally species drawings, v2 (2 November 2026). Designed for Tally: original drawings, MIT License,
   Copyright (c) 2026 Daniel Brady. No outside assets, no dependencies, no build step.

   One drawing function per species. A strain or colour morph is parameters, never a new drawing:
     TallySpecies.draw('mouse', { view: 'top', coat: '#2c2c2f', eye: '#151a19', pattern: 'solid', size: 24 })
     TallySpecies.draw('mouse', { strain: 'BALB/c', view: 'side', size: 70 })
   Every call returns an SVG string. Rules: STYLE.md in this folder. */
(function (root) {
  'use strict';

  const CREDIT = 'Designed for Tally. Original drawing, MIT, Copyright (c) 2026 Daniel Brady.';
  const r1 = n => Math.round(n * 10) / 10;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // Colours come from callers, so only plain colour values pass; anything else falls back to the default.
  const COLOUR = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20}|var\(--[a-z0-9-]{1,40}(, ?#[0-9a-fA-F]{3,8})?\))$/;
  const col = (v, dflt) => (typeof v === 'string' && COLOUR.test(v.trim()) ? v.trim() : dflt);

  // Relative luminance of a hex colour (0 black, 1 white); other values count as mid.
  function lum(hex) {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex || ''); if (!m) return 0.3;
    let h = m[1]; if (h.length === 3) h = h.replace(/./g, c => c + c);
    const ch = i => { const v = parseInt(h.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * ch(0) + 0.7152 * ch(2) + 0.0722 * ch(4);
  }
  // The print role of a colour: light prints as paper, mid as a 35 % screen, dark as full ink.
  const roleOf = hex => { const L = lum(hex); return L > 0.6 ? 'light' : L < 0.04 ? 'dark' : 'mid'; };

  /* ---------- the kit: flat fills, one hairline ---------- */
  let HAIR = 0.9;          // hairline width in drawing units; draw() sets it from the size so it stays about 1 px
  let BIG = true;          // glints and fine marks only when the drawing is large enough to show them
  const tone = (role, hex) => `var(--ts-p-${role},${hex})`;
  const hairStyle = () => `stroke:var(--ts-line,#26302d);stroke-opacity:var(--ts-hair-o,.5);stroke-width:${r1(HAIR * 100) / 100};stroke-linejoin:round`;
  // P: a shape (fill, with the hairline unless bare); L: a line in a tone (legs, tails, veins, stripes)
  const P = (d, role, hex, bare = false, extra = '') => `<path d="${d}" style="fill:${tone(role, hex)};${bare ? 'stroke:none' : hairStyle()}${extra}"/>`;
  const L = (d, role, hex, w, extra = '') => `<path d="${d}" style="fill:none;stroke:${tone(role, hex)};stroke-width:${w};stroke-linecap:round;stroke-linejoin:round${extra}"/>`;
  const C = (cx, cy, r, role, hex, bare = true) => `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r)}" style="fill:${tone(role, hex)};${bare ? 'stroke:none' : hairStyle()}"/>`;
  const E = (cx, cy, rx, ry, role, hex, bare = true, extra = '') => `<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(rx)}" ry="${r1(ry)}" style="fill:${tone(role, hex)};${bare ? 'stroke:none' : hairStyle()}${extra}"/>`;
  // The eye: one dot; a paper glint only at gallery sizes, so it reads on a black coat.
  const EYE = (x, y, r, hex = '#151a19', role = 'dark') => C(x, y, r, role, hex) + (BIG ? C(x + r * 0.35, y - r * 0.35, r * 0.34, 'glint', '#ffffff') : '');

  const rot = (x, y, a, cx = 0, cy = 0) => { const c = Math.cos(a), s = Math.sin(a); return [r1(cx + x * c - y * s), r1(cy + x * s + y * c)]; };
  const mirrorX = (d, w) => d.replace(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g, (m, x, y) => `${r1(w - parseFloat(x))} ${y}`);
  // A closed smooth curve through points (Catmull-Rom as cubic Beziers).
  function smooth(pts) {
    const n = pts.length; let d = `M${pts[0].join(' ')}`;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const c1 = [r1(p1[0] + (p2[0] - p0[0]) / 6), r1(p1[1] + (p2[1] - p0[1]) / 6)];
      const c2 = [r1(p2[0] - (p3[0] - p1[0]) / 6), r1(p2[1] - (p3[1] - p1[1]) / 6)];
      d += ` C${c1.join(' ')} ${c2.join(' ')} ${p2.join(' ')}`;
    }
    return d + ' Z';
  }
  function capsule(cx, cy, len, rad, deg) {
    const a = deg * Math.PI / 180, h = len / 2 - rad, p = (x, y) => rot(x, y, a, cx, cy).join(' ');
    return `M${p(-h, -rad)} L${p(h, -rad)} A${rad} ${rad} 0 0 1 ${p(h, rad)} L${p(-h, rad)} A${rad} ${rad} 0 0 1 ${p(-h, -rad)} Z`;
  }

  // An open smooth curve through points; dense() gives the same curve as points (closed if asked), for the fur and combs.
  const cr = (p0, p1, p2, p3) => [[p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]];
  function curve(pts) {
    const n = pts.length; let d = `M${pts[0].join(' ')}`;
    for (let i = 0; i < n - 1; i++) {
      const [c1, c2] = cr(pts[Math.max(i - 1, 0)], pts[i], pts[i + 1], pts[Math.min(i + 2, n - 1)]);
      d += ` C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${pts[i + 1].join(' ')}`;
    }
    return d;
  }
  function dense(pts, closed = false) {
    const n = pts.length, res = [], at = i => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p1 = at(i), p2 = at(i + 1), [c1, c2] = cr(at(i - 1), p1, p2, at(i + 2));
      for (let k = 0; k < 8; k++) { const t = k / 8, u = 1 - t; res.push([0, 1].map(j => u * u * u * p1[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * p2[j])); }
    }
    res.push(closed ? res[0] : pts[n - 1]);
    return res;
  }
  // Points every `step` units along a line of points, each with its unit tangent.
  function along(pts, step) {
    const res = []; let need = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], len = Math.hypot(dx, dy); if (!len) continue;
      for (; need <= len; need += step) res.push({ x: pts[i][0] + dx * need / len, y: pts[i][1] + dy * need / len, tx: dx / len, ty: dy / len });
      need -= len;
    }
    return res;
  }
  // The unit normal at such a point, on the side away from (cx, cy).
  const away = (q, cx, cy) => ((q.x - cx) * q.ty - (q.y - cy) * q.tx >= 0 ? [q.ty, -q.tx] : [-q.ty, q.tx]);
  // Fur: the line of points redrawn as a row of tufts pointing away from its middle (closed: a tufted outline); lean pulls the tufts down the page.
  function furry(pts, amp, step, closed = true, lean = 0) {
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = closed ? pts.reduce((a, p) => a + p[1], 0) / pts.length : -1e4;
    const d = along(pts, step).map((q, i) => {
      const j = Math.sin(i * 12.9898) * 43758.5453, n = away(q, cx, cy), a = i % 2 ? amp * (0.6 + 0.8 * (j - Math.floor(j))) : 0;
      return `${(q.x + n[0] * a).toFixed(2)} ${(q.y + n[1] * a + lean * a).toFixed(2)}`;
    });
    return 'M' + d.join(' L') + (closed ? ' Z' : '');
  }
  // Picture pixels to canvas units: scale k, picture point (x0, y0) lands on (ox, oy).
  const fit = (k, x0, y0, ox, oy) => pts => pts.map(([x, y]) => [r1(ox + (x - x0) * k), r1(oy + (y - y0) * k)]);

  /* ---------- rodents: mouse and rat share one function; the look is parameters ---------- */
  const SKIN = '#e6aaa3', SKIN_DARK = '#6e5a58';
  function rodentLook(o, rat) {
    const coat = col(o.coat, rat ? '#b9b1a6' : '#8f8a84');
    const dark = lum(coat) < 0.04;
    const pattern = ['solid', 'agouti', 'hooded'].includes(o.pattern) ? o.pattern : 'solid';
    const eye = col(o.eye, '#151a19');
    return {
      coat, coatRole: roleOf(coat), pattern, dark,
      belly: col(o.belly, '#e2d3b6'),
      hood: col(o.hood, '#2c2c2f'),
      eye, eyeRole: eye === '#151a19' ? 'dark' : 'mid',
      skin: col(o.skin, dark ? SKIN_DARK : SKIN),
    };
  }
  const RODENT = {
    // side view, 120 x 96, facing right. Mouse: big ears, short snout. Rat: longer body, small ears, thick tail.
    mouse: {
      body: 'M22 70 C16 61 19 46 33 40 C47 34 65 35 77 41 C87 46 95 52 103 57.5 C105.5 59.3 104.6 61.8 101.8 62.6 C94 65 88 69 80 72.5 C64 78 34 78 22 70 Z',
      tail: 'M23 68 C11 70 5 78 9 84 C13 90 27 89 44 88', tailW: 2.2,
      ear: [79, 39.5, 7.6], eye: [90, 52.5, 2.3], nose: [103.4, 59.8, 1.7],
      feet: [[36, 77.4, 6, 1.9], [80.5, 74.3, 4, 1.7]],
      belly: 'M28 74.4 C44 78.6 66 77.6 80 72.5 C88 69 94 65 101.8 62.6 C95 62.6 89 63 83 64.4 C68 68 48 72.6 28 74.4 Z',
      hood: 'M103 57.5 C95 52 87 46 77 41 C72 38.6 66 37.2 60 36.8 C60 46 62 56 66 66.8 C72 68.6 76 70.4 80 72.5 C88 69 94 65 101.8 62.6 C104.6 61.8 105.5 59.3 103 57.5 Z',
      stripe: 'M61 40.5 C51 39.6 40 41.2 31 46', stripeW: 6,
    },
    rat: {
      body: 'M15 70 C9 60 13 45 29 40 C47 34 70 35 83 42 C93 47.4 100 53 108 58.3 C110.4 60 109.5 62.4 106.8 63.2 C99 65.5 92 69 83 72.6 C64 78.8 29 79 15 70 Z',
      tail: 'M16 68 C5 70 2 79 7 84.5 C12 90 30 89 48 88.6', tailW: 3.4,
      ear: [80, 41.5, 5.6], eye: [92.6, 53, 2.1], nose: [108.3, 60.7, 1.7],
      feet: [[31, 77.8, 7, 2.1], [84, 74.5, 4.5, 1.8]],
      belly: 'M22 74.8 C40 79 66 78 83 72.6 C92 69 99 65.5 106.8 63.2 C100 63.2 93 63.6 86 65 C70 68.4 46 73 22 74.8 Z',
      hood: 'M108 58.3 C100 53 93 47.4 83 42 C77 39 70 37.4 63 37 C63 47 65 57 69 67.6 C75 69.4 79 71 83 72.6 C92 69 99 65.5 106.8 63.2 C109.5 62.4 110.4 60 108 58.3 Z',
      stripe: 'M64 40.6 C52 39.6 40 41 28 46.5', stripeW: 6.4,
    },
  };
  function rodentSide(o, rat) {
    const k = rodentLook(o, rat), g = RODENT[rat ? 'rat' : 'mouse'];
    const coatFill = (d, bare) => P(d, k.coatRole, k.coat, bare);
    let s = L(g.tail, 'mid', k.skin, g.tailW);
    s += g.feet.map(f => E(f[0], f[1], f[2], f[3], 'mid', k.skin)).join('');
    s += coatFill(g.body);
    if (k.pattern === 'agouti') s += P(g.belly, roleOf(k.belly), k.belly, true);
    if (k.pattern === 'hooded') s += P(g.hood, 'dark', k.hood, true) + L(g.stripe, 'dark', k.hood, g.stripeW);
    const earCoat = k.pattern === 'hooded' ? k.hood : k.coat, earRole = k.pattern === 'hooded' ? 'dark' : k.coatRole;
    s += C(g.ear[0], g.ear[1], g.ear[2], earRole, earCoat, false) + C(g.ear[0] + 0.6, g.ear[1] + 0.4, g.ear[2] * 0.58, 'mid', k.skin);
    s += EYE(g.eye[0], g.eye[1], g.eye[2], k.eye, k.eyeRole) + C(g.nose[0], g.nose[1], g.nose[2], 'mid', k.skin);
    return s;
  }
  // top view, 96 x 96, nose up: the figure that sits in a cage at 12 to 30 px
  const RODENT_TOP = {
    mouse: {
      body: 'M48 12 C51.5 12 54 18 55.5 23 C62 28 65 40 64.5 52 C64 66 58 76 48 76 C38 76 32 66 31.5 52 C31 40 34 28 40.5 23 C42 18 44.5 12 48 12 Z',
      ears: [[39, 27.5, 6], [57, 27.5, 6]], eyes: [[44.3, 21.5], [51.7, 21.5]], eyeR: 1.5, nose: [48, 12.8, 1.4],
      tail: 'M48 75 C48 84 56 85 59 93', tailW: 2.4,
      hood: 'M48 12 C51.5 12 54 18 55.5 23 C59 26 61.5 31 62.6 36.5 C56 39.5 40 39.5 33.4 36.5 C34.5 31 37 26 40.5 23 C42 18 44.5 12 48 12 Z',
      stripe: 'M48 38 L48 69', stripeW: 6,
    },
    rat: {
      body: 'M48 6 C51.2 6 53.6 13 55 19 C62 25 65 39 64.6 54 C64.2 70 58 81 48 81 C38 81 31.8 70 31.4 54 C31 39 34 25 41 19 C42.4 13 44.8 6 48 6 Z',
      ears: [[40.4, 23], [55.6, 23]].map(e => e.concat(4.4)), eyes: [[44.4, 16.5], [51.6, 16.5]], eyeR: 1.4, nose: [48, 6.8, 1.4],
      tail: 'M48 80 C48 86 53 89 55 95', tailW: 3.2,
      hood: 'M48 6 C51.2 6 53.6 13 55 19 C59 22.5 61.8 28 63.2 34 C56 37 40 37 32.8 34 C34.2 28 37 22.5 41 19 C42.4 13 44.8 6 48 6 Z',
      stripe: 'M48 35.5 L48 73', stripeW: 6.4,
    },
  };
  function rodentTop(o, rat) {
    const k = rodentLook(o, rat), g = RODENT_TOP[rat ? 'rat' : 'mouse'];
    const earCoat = k.pattern === 'hooded' ? k.hood : k.coat, earRole = k.pattern === 'hooded' ? 'dark' : k.coatRole;
    let s = L(g.tail, 'mid', k.skin, g.tailW);
    s += g.ears.map(e => C(e[0], e[1], e[2], earRole, earCoat, false)).join('');
    s += P(g.body, k.coatRole, k.coat);
    if (k.pattern === 'hooded') s += P(g.hood, 'dark', k.hood, true) + L(g.stripe, 'dark', k.hood, g.stripeW);
    // the agouti belly is not seen from above: the coat colour alone carries it
    s += g.eyes.map(e => C(e[0], e[1], g.eyeR, k.eyeRole, k.eye)).join('') + C(g.nose[0], g.nose[1], g.nose[2], 'mid', k.skin);
    return s;
  }
  // front view, 96 x 96: a sitting animal facing the viewer
  function rodentFront(o, rat) {
    const k = rodentLook(o, rat);
    const headCol = k.pattern === 'hooded' ? k.hood : k.coat, headRole = k.pattern === 'hooded' ? 'dark' : k.coatRole;
    const er = rat ? 6.6 : 9, ex = rat ? 15 : 16, ey = rat ? 30 : 29;
    let s = E(48, 68, 21, 20, k.coatRole, k.coat, false);
    if (k.pattern === 'agouti') s += E(48, 72, 12, 14, roleOf(k.belly), k.belly);
    s += E(41, 87, 4.5, 2.2, 'mid', k.skin) + E(55, 87, 4.5, 2.2, 'mid', k.skin);
    s += C(48 - ex, ey, er, headRole, headCol, false) + C(48 + ex, ey, er, headRole, headCol, false);
    s += C(48 - ex, ey + 0.5, er * 0.58, 'mid', k.skin) + C(48 + ex, ey + 0.5, er * 0.58, 'mid', k.skin);
    s += P(rat ? 'M48 30 C57 30 62 37 61 45 C60 52 54 59 48 60 C42 59 36 52 35 45 C34 37 39 30 48 30 Z'
      : 'M48 30 C57 30 63 36 63 44 C63 52 56 57 48 57 C40 57 33 52 33 44 C33 36 39 30 48 30 Z', headRole, headCol);
    s += EYE(42, 43, 2.3, k.eye, k.eyeRole) + EYE(54, 43, 2.3, k.eye, k.eyeRole) + C(48, rat ? 56 : 52.5, 1.9, 'mid', k.skin);
    return s;
  }

  /* ---------- the placeholder: a plain grey quadruped, same footprint and eye as the mouse side view ---------- */
  function animal(o) {
    const g = col(o.coat, 'var(--ts-ghost,#c7cfcc)'), d = 'var(--ts-ghost-d,#a9b3b0)';
    let s = L('M36 64 L36 79 M73 62 L73 78', 'mid', d, 6.4);
    s += L('M26 56 C19 53 16 48 16 42', 'mid', g, 4.6);
    s += L('M28 64 L28 80 M80 62 L80 79', 'mid', g, 6.8);
    s += P('M24 56 C24 46 34 42 48 42 C60 42 70 43 78 46 C82 41.4 88 40 93 41.5 C100 43.5 104 49 103.6 55 C103.2 61 98 65.6 92 66 C86 66.4 82 65 78 63 C72 67 60 68 48 68 C34 68 24 64 24 56 Z', 'mid', g);
    s += P('M82 44.5 C79.5 37 83 31.5 89.6 30.4 C91 37 88.4 42.4 84.4 45.6 Z', 'mid', d);
    s += EYE(90, 52.5, 2.3);
    return s;
  }

  /* ---------- insects ---------- */
  function fly(o) {   // Drosophila adult, from above, head up
    const eye = col(o.eye, '#c8312b'), leg = '#4a3620';
    const legs = 'M54 41 C47 37 43 31 41 25 M53 46 C45 46.5 39 49.5 35 54 M54 51 C47 57 43 65 42 73';
    let s = L(legs + ' ' + mirrorX(legs, 120), 'dark', leg, 1.3);
    s += E(60, 64, 9.5, 14, 'mid', col(o.coat, '#d2a95e'), false);
    s += L('M51.5 62 C56 64 64 64 68.5 62 M52 68.5 C56 70.5 64 70.5 68 68.5 M54.5 74.6 C57.5 76 62.5 76 65.5 74.6', 'dark', '#4a3218', 2.4);
    const wing = 'M56.5 46 C46 51 36 63 36 75 C36 81.5 42.5 82 46 78 C52 70 56 58 57.5 48 Z';
    s += P(wing, 'light', '#e4eef3', false, ';fill-opacity:.72') + P(mirrorX(wing, 120), 'light', '#e4eef3', false, ';fill-opacity:.72');
    s += E(60, 44, 9.6, 8.6, 'mid', '#a87a3e', false);
    s += E(60, 30.5, 8.6, 6.4, 'mid', '#b8884a', false);
    const er = lum(eye) > 0.6 ? 'light' : 'dark';   // in print: red eyes ink, white eyes paper
    s += E(52.6, 29.5, 4.2, 5.2, er, eye, false) + E(67.4, 29.5, 4.2, 5.2, er, eye, false);
    return s;
  }
  function flyLarva() {   // third-instar maggot, side, head right
    let s = P('M14 56 C14 47 21 43 33 42.5 C56 41.6 80 43.4 95 48 C101.5 50 106 53 106.4 56.4 C106.4 59.8 102 62 95.4 63.8 C80 68.4 56 70.4 33 69.8 C21 69.6 14 65 14 56 Z', 'light', '#f2ecdf');
    s += L('M30 43.4 C28.4 51 28.4 61 30 69.4 M44 42.6 C42.4 51 42.4 61 44 69.8 M58 42.6 C56.6 51 56.6 61 58 69.6 M72 43.4 C70.8 51 70.8 61 72 68.6 M85 45.4 C84 51 84 60 85 66.2', 'mid', '#cdbf9f', 1);
    s += L('M101.6 57 L106.8 58.4', 'dark', '#3a2a1e', 1.6) + C(17.4, 53.6, 1.4, 'dark', '#6b5644') + C(17.4, 58.6, 1.4, 'dark', '#6b5644');
    return s;
  }
  function silkworm() {   // Bombyx mori larva, side, head right. Drawn by hand after Daniel's reference picture (22 Nov 2026):
    // points are read off the picture by eye, in its own pixels, and fitted to the canvas. Five tones (STYLE.md, Bombyx exception).
    // Anatomy: head, thorax T1 to T3 (one jointed leg each), abdomen A1 to A10 (prolegs on A3 to A6, horn on A8, anal proleg last).
    const cream = '#f5edda', shade = '#e3d6b8', crease = '#b8a582', head = '#b29f86', dark = '#6b5846';
    const f = fit(0.1084, 15, 380, 5, 48), sm = pts => smooth(f(pts)), cv = pts => curve(f(pts));
    if (HAIR <= 0.6) HAIR = 0.35;   // a large drawing: keep the hairline fine beside the creases
    const top = [[15, 418], [22, 397], [40, 371], [65, 347], [88, 333], [97, 313], [102, 299], [108, 305], [116, 319], [140, 317], [165, 317], [185, 324], [205, 313], [230, 310], [255, 311], [275, 318], [295, 305], [320, 302], [345, 303], [365, 310], [385, 298], [410, 296], [435, 297], [455, 304], [475, 293], [500, 291], [525, 292], [545, 299], [565, 290], [588, 288], [612, 289], [630, 296], [650, 287], [672, 285], [696, 286], [715, 293], [735, 283], [757, 281], [780, 282], [800, 289], [818, 270], [842, 264], [866, 265], [885, 273], [900, 265], [915, 264], [932, 269], [945, 280], [958, 286], [972, 300], [985, 322], [996, 348], [1003, 375], [1005, 400], [1001, 424], [986, 440]];
    const under = [[965, 446], [945, 440], [915, 447], [885, 440], [842, 448], [800, 438], [757, 447], [715, 438], [672, 447], [630, 440], [588, 455], [545, 446], [500, 455], [455, 446], [410, 455], [365, 446], [320, 455], [275, 444], [230, 446], [185, 436], [140, 438], [100, 438], [80, 446], [60, 453]];
    const body = sm(top.concat(under, [[40, 449], [24, 438]]));
    // a fleshy proleg with its dark row of hooks
    const proleg = x => P(sm([[x - 32, 438], [x - 29, 464], [x - 22, 484], [x - 10, 495], [x + 10, 495], [x + 21, 485], [x + 27, 464], [x + 31, 438]]), 'light', cream)
      + P(sm([[x - 17, 488], [x, 485], [x + 17, 488], [x + 11, 497], [x - 11, 497]]), 'dark', dark, true);
    // a jointed thoracic leg: three tapering joints and a pointed claw, leaning towards the head
    const leg = (x, k) => {
      const q = (a, b) => [x + a * 1.25 + b * k * 0.16, 432 + b * k];
      let g = P(sm([q(-14, 0), q(-13, 16), q(-9, 30), q(-4, 42), q(2, 53), q(6, 41), q(9, 28), q(12, 15), q(14, 0)]), 'light', cream);
      g += P(sm([q(-5, 39), q(6, 38), q(4, 46), q(2, 54), q(-1, 47)]), 'dark', dark, true);
      if (BIG) g += L(cv([q(-12, 20), q(0, 23), q(11, 19)]) + ' ' + cv([q(-7, 33), q(1, 35), q(8, 31)]), 'mid', crease, 0.2);
      return g;
    };
    let s = [588, 500, 410, 320].map(proleg).join('');
    s += P(sm([[28, 436], [33, 455], [42, 467], [60, 470], [74, 462], [82, 444]]), 'light', cream) + P(sm([[40, 463], [55, 462], [69, 463], [61, 471], [44, 470]]), 'dark', dark, true);   // anal proleg
    s += leg(842, 1.15) + leg(913, 1.08) + leg(962, 0.95);
    s += P(body, 'light', cream, true);
    const belly = under.slice(1, -1);
    s += P(sm(belly.concat(belly.slice().reverse().map(([x, y], i) => [x, y - 22 - (i % 2) * 8]))), 'light', shade, true);
    // the folds: one crease per segment boundary, each with a flat shadow on its hind side
    const folds = [[88, 333, 440], [185, 324, 436], [275, 318, 444], [365, 310, 446], [455, 304, 446], [545, 299, 446], [630, 296, 440], [715, 293, 438], [800, 289, 438], [885, 273, 440], [945, 280, 440]];
    const line = (x, a, b, i) => [[x, a], [x - 9 + (i % 3) * 3, a + (b - a) * 0.35], [x - 4 - (i % 2) * 4, a + (b - a) * 0.75], [x + 3, b]];
    s += L(folds.map(([x, a, b], i) => cv(line(x - 8, a + 12, b - 26, i))).join(' '), 'light', shade, 0.9);
    s += L(folds.map(([x, a, b], i) => cv(line(x, a + 1, b - 20, i))).join(' '), 'mid', crease, BIG ? 0.3 : 0.8);
    if (BIG) {   // wrinkles: the fold along the flank, and short creases beside each segment line
      let w = '';
      folds.forEach(([x, a, b], i) => {
        const nx = i + 1 < folds.length ? folds[i + 1][0] : 0, d = (i % 3) * 3;
        if (nx) w += ' ' + cv([[x + 8, 421 + d], [(x + nx) / 2, 431 - d], [nx - 14, 423 + d]]);
        w += ' ' + cv([[x + 15, a + 10], [x + 10 + d, a + 30], [x + 12, a + 50 + d * 2]]) + ' ' + cv([[x - 20, b - 54 - d], [x - 17, b - 36], [x - 22, b - 20]]) + ' ' + cv([[x + 12, b - 44], [x + 16 - d, b - 30], [x + 12, b - 18]]);
      });
      s += L(w.trim(), 'mid', crease, 0.2);
      s += [[965, 400], [757, 386], [672, 388], [588, 390], [500, 392], [410, 395], [320, 398], [230, 400], [150, 400]].map(([x, y]) => { const [a, b] = f([[x, y]])[0]; return E(a, b, 0.42, 0.66, 'dark', dark); }).join('');   // spiracles: T1 and A1 to A8
    }
    s += `<path d="${body}" style="fill:none;${hairStyle()}"/>`;
    s += P(sm([[1000, 380], [1019, 391], [1029, 415], [1024, 441], [1009, 455], [992, 450], [983, 430], [983, 404], [989, 389]]), 'mid', head);   // head capsule
    s += P(sm([[987, 440], [999, 446], [1004, 458], [993, 461], [984, 451]]), 'dark', dark, true);   // mouthparts
    if (BIG) s += L(cv([[1004, 384], [1008, 410], [1003, 438]]), 'dark', dark, 0.2) + C(f([[1016, 432]])[0][0], f([[1016, 432]])[0][1], 0.3, 'dark', dark);
    return s;
  }
  function silkMoth() {   // Bombyx mori adult male, from above, wings spread, head up. Drawn by hand after Daniel's reference picture (as silkworm).
    const cream = '#f5eedc', tuft = '#c4b28d', brown = '#a98862', eye = '#5a4b40';
    const f = fit(0.1213, 1518, 35, 60, 13.5), sm = pts => smooth(f(pts)), cv = pts => curve(f(pts));
    const both = (d, fn) => fn(d) + fn(mirrorX(d, 120));
    const xy = p => `${r1(p[0])} ${r1(p[1])}`;
    if (HAIR <= 0.6) HAIR = 0.35;   // a large drawing: keep the hairline fine beside the fur
    // forewing: falcate (hooked) apex, outer margin slightly concave below it; hindwing rounded, tucked under the forewing
    const foreP = [[1452, 214], [1400, 186], [1340, 168], [1270, 155], [1200, 147], [1140, 146], [1098, 151], [1070, 160], [1052, 172], [1040, 186], [1036, 200], [1042, 208], [1052, 203], [1064, 196], [1078, 198], [1088, 214], [1094, 240], [1102, 270], [1116, 300], [1142, 333], [1180, 362], [1218, 382], [1264, 371], [1324, 350], [1384, 325], [1446, 300]];
    const hindP = [[1446, 292], [1384, 312], [1304, 342], [1226, 374], [1204, 405], [1204, 448], [1226, 490], [1266, 515], [1316, 523], [1366, 515], [1406, 495], [1433, 465], [1448, 430]];
    let s = both(sm(hindP), d => P(d, 'light', cream)) + both(sm(foreP), d => P(d, 'light', cream));
    if (BIG) {   // very light veins from the wing bases
      const ray = (x, y, ends) => ends.map(([a, b]) => cv([[x, y], [(x + a) / 2, (y + b) / 2 - 6], [a, b]])).join(' ');
      const veins = ray(1448, 232, [[1150, 150], [1080, 160], [1078, 200], [1096, 250], [1122, 305], [1165, 350], [1215, 376], [1290, 358]]) + ' ' + ray(1446, 372, [[1210, 420], [1212, 462], [1244, 502], [1292, 518], [1344, 518], [1390, 502], [1424, 474]]);
      s += both(veins, d => L(d, 'light', '#e3d8bf', 0.14));
    }
    // antennae, bipectinate: a shaft curving outwards with a dense branch on both sides at every step, longest near the middle
    const shaft = dense(f([[1504, 128], [1492, 96], [1468, 66], [1430, 47], [1385, 42], [1340, 50], [1300, 72], [1284, 92]]));
    const comb = along(shaft, 0.5), last = comb.length - 1;
    const tip = (q, i, len) => { const n = away(q, 46, 22), u = Math.pow(Math.sin(Math.PI * (0.04 + 0.92 * i / last)), 0.7) * len; return [q.x + n[0] * u + q.tx * Math.abs(u) * 0.6, q.y + n[1] * u + q.ty * Math.abs(u) * 0.6]; };
    if (BIG) s += both(comb.map((q, i) => `M${xy(tip(q, i, 3.4))} L${xy([q.x, q.y])} L${xy(tip(q, i, -4.2))}`).join(' '), d => L(d, 'mid', brown, 0.2));
    else s += both('M' + comb.map((q, i) => xy(tip(q, i, 3.4))).concat(comb.map((q, i) => xy(tip(q, i, -4.2))).reverse()).join(' L') + ' Z', d => P(d, 'mid', tuft, true));
    s += both('M' + shaft.map(xy).join(' L'), d => L(d, 'mid', brown, BIG ? 0.5 : 0.9));
    // the body: fur drawn as a tufted outline, rows of tufts at the segment bands, and fine hairs
    const coat = (pts, amp) => BIG ? P(furry(dense(f(pts), true), amp, 0.7, true, 0.6), 'light', cream, true, `;stroke:${tone('mid', brown)};stroke-width:${r1(HAIR * 70) / 100};stroke-linejoin:round`) : P(sm(pts), 'light', cream);
    s += coat([[1518, 312], [1442, 328], [1429, 380], [1425, 430], [1431, 480], [1446, 525], [1470, 565], [1495, 595], [1518, 607], [1541, 595], [1566, 565], [1590, 525], [1605, 480], [1611, 430], [1607, 380], [1594, 328]], 0.6);
    const rows = [[385, 88], [438, 90], [488, 84], [532, 70], [572, 48]];   // y and half width of each band
    s += L(rows.map(([y, w]) => { const base = dense(f([[1518 - w, y - 4], [1518, y + 6], [1518 + w, y - 4]])); return BIG ? furry(base, 0.8, 0.7, false) : 'M' + base.map(xy).join(' L'); }).join(' '), 'mid', tuft, BIG ? 0.22 : 0.7);
    s += E(54.6, 27.3, 1.7, 2.1, 'dark', eye) + E(65.4, 27.3, 1.7, 2.1, 'dark', eye);   // eyes, half under the fur
    s += coat([[1518, 150], [1560, 146], [1596, 170], [1612, 215], [1610, 262], [1596, 305], [1566, 336], [1518, 346], [1470, 336], [1440, 305], [1426, 262], [1424, 215], [1440, 170], [1476, 146]], 0.7);
    s += coat([[1518, 116], [1542, 120], [1554, 138], [1546, 158], [1518, 164], [1490, 158], [1482, 138], [1494, 120]], 0.4);
    if (BIG) {
      let h = '';
      for (let y = 130, r = 0; y <= 585; y += 17, r++) {
        const w = y < 165 ? 24 : y < 210 ? 30 + (y - 165) : y < 480 ? 78 : 78 - (y - 480) * 0.5;
        for (let x = -w + (r % 2) * 7; x <= w; x += y < 340 ? 16 : 26) {
          const j = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453, k = j - Math.floor(j);
          const [a, b] = f([[1518 + x + (k - 0.5) * 12, y + k * 9]])[0];
          h += `M${a} ${b} l${r1(x * 0.008 + (k - 0.5) * 0.5)} ${r1((y < 340 ? 2.2 : 1.3) + k * 1.4)} `;
        }
      }
      s += L(h.trim(), 'mid', tuft, 0.14);
    }
    return s;
  }

  /* ---------- other animals ---------- */
  function human(o) {   // neutral person: no gender, skin tone, hair or clothing
    const c = col(o.coat, '#9fb0c6');
    return C(60, 22, 9, roleOf(c), c, false) +
      P('M44.6 37.6 C45 34.4 50 33.2 60 33.2 C70 33.2 75 34.4 75.4 37.6 L79.4 59 C80 62.4 76 63.6 74.8 60.6 L71 47 L71 85.6 C71 89.2 64 89.2 64 85.6 L61.4 64 L58.6 64 L56 85.6 C56 89.2 49 89.2 49 85.6 L49 47 L45.2 60.6 C44 63.6 40 62.4 40.6 59 Z', roleOf(c), c);
  }
  function nematode() {   // C. elegans hermaphrodite, side, head right; blunt head, pointed tail
    const N = 48, pts = [];
    for (let i = 0; i <= N; i++) { const t = i / N; pts.push([10 + 98 * t, 50 + 13 * Math.sin(t * Math.PI * 2.1 + 0.4)]); }
    const half = t => 4.4 * Math.min(1, Math.pow(t / 0.3, 0.9)) * Math.min(1, Math.pow((1 - t) / 0.05, 0.5)) + 0.2;
    const Lp = [], Rp = [];
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1]; const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
      const w = half(i / N);
      Lp.push([r1(p[0] - dy * w), r1(p[1] + dx * w)]); Rp.push([r1(p[0] + dy * w), r1(p[1] - dx * w)]);
    });
    let s = P('M' + Lp.concat(Rp.reverse()).map(p => p.join(' ')).join(' L') + ' Z', 'light', '#e8e2d2');
    const gut = pts.slice(Math.round(N * 0.18), Math.round(N * 0.84));
    s += L('M' + gut.map(p => p.map(r1).join(' ')).join(' L'), 'mid', '#c2b18f', 1.4);
    const bulb = pts[Math.round(N * 0.87)];
    s += C(bulb[0], bulb[1], 2.5, 'mid', '#a48d68');
    return s;
  }
  function zebrafish(o) {   // Danio rerio, side, head right
    const gold = col(o.coat, '#efdca4'), blue = col(o.stripe, '#2b4b8f');
    let s = P('M20 50 C14 44.4 9 39.6 4 36 C6.6 42 7.6 46 8.6 50 C7.6 54 6.6 58 4 64 C9 60.4 14 55.6 20 50 Z', 'light', gold);
    s += P('M62 41 C65 35.6 71 34.4 76 40.6 Z M60 59 C63.4 64.8 70 65.8 74.4 59.4 Z', 'light', gold);
    s += P('M16 50 C28 44.6 50 40.4 72 40.4 C88 40.4 101 44 108.4 49.4 C109.4 50.2 109.4 51 108.4 51.8 C101 56.6 88 59.6 72 59.6 C50 59.6 28 55.4 16 50 Z', 'light', gold);
    s += L('M30 46.6 C48 43.6 72 43.4 92 46.4 M26 50.6 C48 49.4 74 49.4 99 50.8 M30 54.4 C48 56.6 72 56.6 92 54.4', 'dark', blue, 2.1);
    s += L('M8.4 46 L18 50 L8.4 54', 'dark', blue, 1.4);
    s += EYE(99, 48.6, 2.6);
    return s;
  }
  function xenopus() {   // Xenopus laevis, from above: dorsal eyes, big webbed hind feet with claws
    const olive = '#8d9764', dark = '#6f7a4c', web = '#a9b07e';
    const thigh = 'M50 60 C40 57.6 32.4 61.6 33 68 C33.6 74 41 77.6 47.4 79.4';
    const foot = 'M47 77.6 C42 83.6 38 89.6 35.6 93.6 C42 96.4 50.4 95.4 54.6 91 C52.6 86 50.4 81.6 47 77.6 Z';
    const arm = 'M47.6 37 C43.4 38 40.4 41 39.4 45.4';
    let s = P(foot, 'light', web) + P(mirrorX(foot, 120), 'light', web);
    if (BIG) s += L('M37.4 94.4 L35.6 96.6 M43.6 95.6 L42.8 98 M50.4 94 L51 96.4 M82.6 94.4 L84.4 96.6 M76.4 95.6 L77.2 98 M69.6 94 L69 96.4', 'dark', '#26302d', 1.3);
    s += L(thigh + ' ' + mirrorX(thigh, 120), 'mid', dark, 7) + L(arm + ' ' + mirrorX(arm, 120), 'mid', dark, 3.4);
    s += P('M60 15 C67.6 15 72.6 19 73.6 27 C77.6 37 78.6 51 74 61.6 C70 68 50 68 46 61.6 C41.4 51 42.4 37 46.4 27 C47.4 19 52.4 15 60 15 Z', 'mid', olive);
    s += EYE(54.4, 24, 2.4) + EYE(65.6, 24, 2.4);
    return s;
  }

  /* ---------- plants ---------- */
  function arabidopsis() {   // rosette from above; the meristem is the Oscail dot
    const cx = 60, cy = 48, greens = ['#5c9846', '#72ad58'];
    let s = '';
    for (let i = 0; i < 9; i++) {
      const a = (i * 137.5 + 10) * Math.PI / 180, Ln = i < 5 ? 34 - i * 1.2 : 26 - (i - 5) * 2;
      const p = (x, y) => rot(x, y, a, cx, cy).join(' ');
      const d = `M${p(3, -1.4)} L${p(0.38 * Ln, -1.8)} C${p(0.52 * Ln, -0.34 * Ln)} ${p(Ln, -0.36 * Ln)} ${p(Ln, 0)} C${p(Ln, 0.36 * Ln)} ${p(0.52 * Ln, 0.34 * Ln)} ${p(0.38 * Ln, 1.8)} L${p(3, 1.4)} Z`;
      s = P(d, 'mid', greens[i % 2]) + (BIG ? L(`M${p(4, 0)} L${p(0.86 * Ln, 0)}`, 'dark', '#3d6b2e', 0.9) : '') + s;   // younger leaves on top
    }
    return s + C(cx, cy, 3, 'dark', '#2f5626');
  }

  /* ---------- microbes and fungi ---------- */
  function bacteriaRod() {   // rod-shaped bacteria (E. coli type), one flagellum
    const g = '#8cc8b2', d = '#3f7f69';
    let s = L('M86 40 C92 34 96 40 102 34 C108 28 110 34 114 28', 'dark', d, 1.1);
    s += P(capsule(48, 58, 40, 9, -14), 'mid', g) + P(capsule(76, 46, 34, 8.4, -32), 'mid', g) + P(capsule(36, 32, 28, 8, 18), 'mid', g);
    return s;
  }
  function bacteriaCoccus() {   // cocci in a cluster (Staphylococcus type) and a pair
    const g = '#8cc8b2';
    const pts = [[46, 50], [60, 46], [53, 61], [67, 59], [40, 64], [60, 33], [47, 36], [74, 46]];
    let s = pts.map(p => C(p[0], p[1], 7.6, 'mid', g, false)).join('');
    return s + C(90, 70, 6.6, 'mid', g, false) + C(102, 72, 6.6, 'mid', g, false);
  }
  function yeast() {   // budding Saccharomyces cerevisiae: an oval mother cell with a bud, and a single cell
    const c = '#efe0b8', v = '#cdbf96';
    let s = E(88, 70, 12, 9.6, 'light', c, false) + E(86.4, 70.6, 4, 3.4, 'mid', v);
    s += C(77, 31.4, 10.6, 'light', c, false);
    s += E(50, 50, 24, 19.4, 'light', c, false) + E(46, 52, 8.4, 7.4, 'mid', v);
    if (BIG) s += C(30.6, 42, 1.6, 'mid', '#c4b58c', false);   // a bud scar
    return s;
  }
  function mould() {   // filamentous mould: hyphae and one conidiophore with chains of conidia (Aspergillus type)
    const h = '#b9a98c', ves = '#d9c9a5', con = '#4f8f7c';
    let s = L('M8 84 C28 81 48 86 68 82.4 C86 79.4 100 83 114 80.6 M30 82.6 C34 87 38 89 46 91 M82 80.8 C86 75.4 92 73 100 73 M54 84.4 C50 88 46 90 40 90.6', 'mid', h, 1.6);
    s += L('M64 82.6 C62.6 70 61.4 56 61 44', 'mid', h, 2.6);
    for (let i = 0; i < 9; i++) {
      const a = (-165 + i * 18.75) * Math.PI / 180;
      for (let j = 0; j < 3; j++) { const dd = 9.6 + j * 4.8; s += C(61 + Math.cos(a) * dd, 39 + Math.sin(a) * dd, 2.3 - j * 0.15, 'dark', con); }
    }
    return s + C(61, 39, 6.4, 'light', ves, false);
  }
  function mushroom() {   // a mushroom (fruiting body); never used for yeast or mould
    let s = P('M52.6 54 C52 66 50.4 76 48 82.4 C56 84.4 64 84.4 72 82.4 C69.6 76 68 66 67.4 54 Z', 'light', '#efe4cf');
    s += P('M28 54 C28 33 44 22 60 22 C76 22 92 33 92 54 C80 58.4 40 58.4 28 54 Z', 'mid', '#c58f62');
    return s + L('M33 55.4 C46 58.4 74 58.4 87 55.4', 'mid', '#9b6a44', 1.4);
  }
  function cells() {   // adherent cells on a culture dish, from above
    const med = '#fbeef0', cell = '#eab8c2', nuc = '#b97c8a';
    let s = C(60, 48, 41, 'light', med, false) + `<circle cx="60" cy="48" r="37" style="fill:none;${hairStyle()};stroke-opacity:var(--ts-hair-o2,.25)"/>`;
    const spec = [[44, 34, 9, 20, 0.5], [74, 32, 8, -30, 0.45], [40, 60, 8.5, 60, 0.4], [64, 52, 9.5, 10, 0.5], [82, 60, 7.6, -60, 0.45], [58, 72, 7.4, 30, 0.4]];
    spec.forEach(([x, y, R, ph, a]) => {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const t = i / 10 * Math.PI * 2, rr = R * (1 + a * Math.cos(2 * (t - ph * Math.PI / 180)) + 0.16 * Math.cos(3 * t + ph));
        pts.push([r1(x + rr * Math.cos(t)), r1(y + rr * Math.sin(t))]);
      }
      s += P(smooth(pts), 'mid', cell, true) + C(x, y, 2.4, 'dark', nuc);
    });
    return s;
  }

  /* ---------- the catalogue ---------- */
  // views: the first is the default. box: the viewBox for each view.
  const SIDE = '0 0 120 96', SQUARE = '0 0 96 96';
  const SPECIES = {
    animal: { name: 'An animal', latin: 'placeholder', views: { side: [SIDE, animal] } },
    mouse: { name: 'Mouse', latin: 'Mus musculus', views: { side: [SIDE, o => rodentSide(o, false)], top: [SQUARE, o => rodentTop(o, false)], front: [SQUARE, o => rodentFront(o, false)] } },
    rat: { name: 'Rat', latin: 'Rattus norvegicus', views: { side: [SIDE, o => rodentSide(o, true)], top: [SQUARE, o => rodentTop(o, true)], front: [SQUARE, o => rodentFront(o, true)] } },
    fly: { name: 'Fruit fly', latin: 'Drosophila melanogaster, adult', views: { top: [SIDE, fly] } },
    'fly-larva': { name: 'Fruit fly larva', latin: 'Drosophila melanogaster, larva', views: { side: [SIDE, flyLarva] } },
    silkworm: { name: 'Silkworm', latin: 'Bombyx mori, larva', views: { side: [SIDE, silkworm] } },
    'silk-moth': { name: 'Silk moth', latin: 'Bombyx mori, adult', views: { top: [SIDE, silkMoth] } },
    zebrafish: { name: 'Zebrafish', latin: 'Danio rerio', views: { side: [SIDE, zebrafish] } },
    xenopus: { name: 'African clawed frog', latin: 'Xenopus laevis', views: { top: [SIDE, xenopus] } },
    nematode: { name: 'Nematode', latin: 'Caenorhabditis elegans', views: { side: [SIDE, nematode] } },
    arabidopsis: { name: 'Thale cress', latin: 'Arabidopsis thaliana, rosette', views: { top: [SIDE, arabidopsis] } },
    human: { name: 'Person', latin: 'Homo sapiens', views: { front: [SIDE, human] } },
    'bacteria-rod': { name: 'Bacteria, rods', latin: 'for example Escherichia coli', views: { side: [SIDE, bacteriaRod] } },
    'bacteria-coccus': { name: 'Bacteria, cocci', latin: 'for example Staphylococcus', views: { side: [SIDE, bacteriaCoccus] } },
    yeast: { name: 'Yeast', latin: 'Saccharomyces cerevisiae, budding', views: { side: [SIDE, yeast] } },
    mould: { name: 'Mould', latin: 'filamentous fungus, for example Aspergillus', views: { side: [SIDE, mould] } },
    mushroom: { name: 'Mushroom', latin: 'fruiting body', views: { side: [SIDE, mushroom] } },
    cells: { name: 'Cell culture', latin: 'adherent cells on a dish', views: { top: [SIDE, cells] } },
  };

  // Strains: one line each, colours only. Kept small on purpose (Daniel, 2026-11-02).
  // `family: true` marks a name with no substrain: it picks a drawing colour and is never a strain name to print
  // (ARRIVE item 8a asks for the substrain). `was` keeps an old id drawing.
  const ALBINO = { coat: '#f6f2ea', eye: '#c8323a', pattern: 'solid' };
  const strains = {
    mouse: [
      { id: 'C57BL/6', family: true, note: 'black, inbred', look: { coat: '#2c2c2f', pattern: 'solid' } },
      { id: 'BALB/c', family: true, note: 'white (albino), inbred', look: ALBINO },
      { id: '129S1/SvImJ', was: '129', note: 'white-bellied agouti, inbred', look: { coat: '#8b6a49', pattern: 'agouti', belly: '#dccaa9' } },
      { id: 'CD-1', note: 'white (albino), outbred', look: ALBINO },
    ],
    rat: [
      { id: 'Wistar', note: 'white (albino), outbred', look: ALBINO },
      { id: 'Sprague Dawley', note: 'white (albino), outbred', look: ALBINO },
      { id: 'Long-Evans', note: 'hooded (black and white), outbred', look: { coat: '#f6f2ea', pattern: 'hooded', hood: '#2c2c2f' } },
    ],
    fly: [
      { id: 'Wild type', note: 'red eyes', look: { eye: '#c8312b' } },
      { id: 'white (w1118)', note: 'white eyes', look: { eye: '#f6f2ea' } },
    ],
  };

  function draw(id, opts) {
    const o = Object.assign({}, opts || {});
    const sp = SPECIES[id] || SPECIES.animal;
    const st = o.strain && (strains[id] || []).find(x => x.id === o.strain || x.was === o.strain);
    const look = Object.assign({}, st ? st.look : {}, o);   // explicit colours win over the strain
    const viewName = sp.views[o.view] ? o.view : Object.keys(sp.views)[0];
    const [box, fn] = sp.views[viewName];
    const vbW = +box.split(' ')[2], vbH = +box.split(' ')[3];
    const size = +o.size > 0 ? +o.size : 0;   // height in px; 0 = fill the container
    const scale = size ? vbH / size : 0;       // drawing units per px
    HAIR = scale ? Math.max(0.6, scale * 0.9) : 0.9;
    BIG = !size || size >= 48;
    let body = fn(look);
    const rotate = +o.rotate || 0;
    if (rotate) body = `<g transform="rotate(${r1(rotate)} ${vbW / 2} ${vbH / 2})">${body}</g>`;
    const label = o.label || [st ? `${st.id} ${sp.name.toLowerCase()}, ${st.note}` : sp.name, sp.latin, viewName + ' view'].join(', ');
    const dims = size ? ` width="${r1(size * vbW / vbH)}" height="${size}"` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" class="ts-sp" viewBox="${box}"${dims} role="img" aria-label="${esc(label)}"><desc>${esc(CREDIT)}</desc>${body}</svg>`;
  }

  const list = Object.keys(SPECIES).map(id => ({ id, name: SPECIES[id].name, latin: SPECIES[id].latin, views: Object.keys(SPECIES[id].views) }));

  // Theme and print tokens, for a page that lacks them. The organisms keep natural colours in both themes;
  // only the hairline and the placeholder change. Add class ts-print to an ancestor for one-colour print.
  const css = `
svg.ts-sp{overflow:visible;display:inline-block}
:root{--ts-line:#26302d;--ts-ghost:#c7cfcc;--ts-ghost-d:#a9b3b0}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--ts-line:#d6dedb;--ts-ghost:#56625e;--ts-ghost-d:#46514d}}
:root[data-theme="dark"]{--ts-line:#d6dedb;--ts-ghost:#56625e;--ts-ghost-d:#46514d}
.ts-print{--ts-line:#000;--ts-hair-o:1;--ts-p-light:#fff;--ts-p-mid:#a6a6a6;--ts-p-dark:#000;--ts-p-glint:#fff;--ts-ghost:#fff;--ts-ghost-d:#a6a6a6}`;

  root.TallySpecies = Object.freeze({ draw, strains, list, css, credit: CREDIT, version: 2 });
})(typeof globalThis !== 'undefined' ? globalThis : this);
