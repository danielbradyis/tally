/* Tally figures, point layout (Oscail Office). Specification TF-E-3 (points: spread swarm, jitter, none or ties) and
   Daniel's feedback of 12 November 2026: points are never hidden by the mean or interval marks; overlapping points
   are separated; large scatter plots use partial transparency or open markers.
   Evidence (tally/docs/log.md, 12 Nov, block F2):
   - Show every point (Weissgerber et al. 2015, PLoS Biol 13:e1002128). A beeswarm keeps each value exactly at its
     place on the value axis and moves points sideways only, to the nearest free place (the "swarm" method of the
     beeswarm R package, Eklund 2016, and of ggbeeswarm, Clarke and Sherrill-Mix 2017). Random jitter is not
     reproducible and can still overlap, so the default is the swarm; jitter is offered as a deterministic
     low-discrepancy spread (van der Corput sequence by rank), never a random one.
   - Summary marks (mean or median, interval) are drawn beside the swarm, not over it, as in the F1 pictures, and
     points are drawn above every other mark, so no point is ever covered.
   - Overlap in scatter plots: open circles when overlap is light (Cleveland 1985, The Elements of Graphing Data;
     Cleveland and McGill 1984), partial transparency when it is heavy, chosen so that the usual pile of k
     overlapping points reaches 90% cover: alpha = 1 - 0.1^(1/k) (alpha compositing; Porter and Duff 1984).
   All distances are in pt at the figure's true size, so "overlap" means overlap on the printed page.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const F = root.TallyFigures = root.TallyFigures || {};
  const EPS = 1e-9;
  const MAX_SWARM = 300;   // points per group laid out as a swarm (all values tied costs about n^3 / 4 steps)
  const MAX_DEPTH = 50;    // scatterMarks stops counting a pile at this depth

  /* Sideways offsets for points at positions ys (pt along the value axis) of diameter d (pt), separated by `gap` pt.
     Deterministic: points are placed in order of value (ties by input order); each takes the free offset nearest the
     centre line, on alternating sides when two are equally near. Returns offsets in input order. */
  function swarmOffsets(ys, d, gap = 0) {
    const n = ys.length, D = d + gap, out = new Array(n).fill(0);
    const order = ys.map((y, i) => i).sort((a, b) => ys[a] - ys[b] || a - b);
    const placed = [];   // { y, x } in order of y
    let flip = 1;
    for (const i of order) {
      const y = ys[i], near = [];
      for (let k = placed.length - 1; k >= 0 && y - placed[k].y < D - EPS; k--) near.push(placed[k]);
      const cands = [0];
      for (const p of near) { const dx = Math.sqrt(Math.max(0, D * D - (y - p.y) ** 2)); cands.push(p.x + dx, p.x - dx); }
      cands.sort((a, b) => Math.abs(a) - Math.abs(b) || (a - b) * flip);
      for (let k = cands.length - 1; k > 0; k--) if (Math.abs(cands[k] - cands[k - 1]) < 1e-9) cands.splice(k, 1);
      let x = 0;
      for (const c of cands) if (near.every(p => (c - p.x) ** 2 + (y - p.y) ** 2 >= D * D - 1e-6)) { x = c; break; }
      if (x !== 0) flip = -Math.sign(x);
      placed.push({ y, x }); out[i] = x;
    }
    return out;
  }

  /* van der Corput (base 2) value for rank r, in [0, 1). */
  function corput(r) { let v = 0, f = 0.5; for (r += 1; r > 0; r >>= 1, f /= 2) if (r & 1) v += f; return v; }

  /* Lays out one group's points. ys: positions in pt; o: { diameter (pt), gap (pt), spread, maxHalf (pt) }.
     Returns { x: offsets in pt (input order), half: half-width used, squeezed, overlapping }. */
  function group(ys, o) {
    const d = o.diameter, maxHalf = Math.max(0, o.maxHalf);
    let x;
    if (o.spread === 'none') x = ys.map(() => 0);
    else if (o.spread === 'ties') {   // every point exactly at its value; only equal values sit side by side, centred (Weissgerber 2015, Ho 2019; 7 Dec 2026)
      const at = new Map(), step = d + (o.gap || 0); x = ys.map(() => 0);
      ys.forEach((y, i) => { const k = Math.round(y * 1e6); if (!at.has(k)) at.set(k, []); at.get(k).push(i); });
      for (const q of at.values()) q.forEach((i, j) => { x[i] = (j - (q.length - 1) / 2) * step; });
    }
    else if (o.spread === 'jitter') {
      const order = ys.map((y, i) => i).sort((a, b) => ys[a] - ys[b] || a - b), rank = new Array(ys.length);
      order.forEach((i, r) => { rank[i] = r; });
      x = ys.map((y, i) => (corput(rank[i]) * 2 - 1) * maxHalf);
    } else if (ys.length > MAX_SWARM) {   // a swarm of thousands is slow and too wide anyway: an even spread, then see-through points
      x = group(ys, Object.assign({}, o, { spread: 'jitter' })).x;
    } else x = swarmOffsets(ys, d, o.gap || 0);
    let half = 0, squeezed = false;
    for (const v of x) if (Math.abs(v) > half) half = Math.abs(v);   // a loop: no spread of a large array
    if (half > maxHalf + EPS) { const k = maxHalf / half; x = x.map(v => v * k); half = maxHalf; squeezed = true; }
    return { x, half, squeezed, overlapping: overlaps(x, ys, d) };
  }

  /* True when any two circles of diameter d at (x[i], ys[i]) overlap. A grid of d-sized cells: each point is compared
     only with points in its own and the eight next cells, and the search stops at the first overlap. */
  function overlaps(x, ys, d) {
    if (!(d > 0)) return false;
    const cells = new Map();
    for (let i = 0; i < ys.length; i++) {
      const ci = Math.floor(x[i] / d), cj = Math.floor(ys[i] / d);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of cells.get((ci + a) + ',' + (cj + b)) || []) {
        if ((x[i] - x[j]) ** 2 + (ys[i] - ys[j]) ** 2 < d * d - 1e-6) return true;
      }
      const k = ci + ',' + cj; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i);
    }
    return false;
  }

  /* Points and summary marks for groups on a band axis (dot plots). Every group's points sit on the left of its band
     centre line; its summary mark (a short line at the average and a vertical interval) sits to their right, clear of
     every point by `markGap` pt. So the marks can never hide a point, whatever the data.
     groups: [{ ys: [pt], summary: { at, lo, hi } in pt or null }]; o: { band (pt), centres: [pt], diameter, gap,
     spread, markWidth (pt, the average line's length), markGap (pt) }.
     Returns per group { points: [{x, y}], mark: { x, x1, x2, at, lo, hi } or null, squeezed, overlapping }. */
  function dots(groups, o) {
    const r = o.diameter / 2, markW = o.markWidth, gapM = o.markGap;
    // the swarm and the mark share the band, keeping 15% of it free on each side between groups
    const usable = o.band * 0.7;
    return groups.map((g, gi) => {
      const hasMark = !!g.summary;
      const room = hasMark ? usable - gapM - markW - 2 * r : usable - 2 * r;
      const lay = group(g.ys, { diameter: o.diameter, gap: o.gap, spread: o.spread, maxHalf: Math.max(0, room / 2) });
      // centre the whole (points plus mark) on the band centre
      const total = 2 * lay.half + 2 * r + (hasMark ? gapM + markW : 0);
      const pointsCentre = o.centres[gi] - total / 2 + r + lay.half;
      const points = g.ys.map((y, i) => ({ x: pointsCentre + lay.x[i], y }));
      let mark = null;
      if (hasMark) {
        const x1 = pointsCentre + lay.half + r + gapM, x2 = x1 + markW;
        mark = { x: (x1 + x2) / 2, x1, x2, at: g.summary.at, lo: g.summary.lo, hi: g.summary.hi };
      }
      return { points, mark, squeezed: lay.squeezed, overlapping: lay.overlapping };
    });
  }

  /* Smallest gap (pt) between any point's edge and a mark's box (negative when a point is under a mark). */
  function clearance(points, r, mark, lineWidth) {
    if (!mark) return Infinity;
    const half = (lineWidth || 0) / 2, box = { x1: mark.x1 - half, x2: mark.x2 + half, y1: Math.min(mark.lo, mark.hi, mark.at) - half, y2: Math.max(mark.lo, mark.hi, mark.at) + half };
    let best = Infinity;
    for (const p of points) {
      const dx = Math.max(box.x1 - p.x, 0, p.x - box.x2), dy = Math.max(box.y1 - p.y, 0, p.y - box.y2);
      best = Math.min(best, Math.hypot(dx, dy) - r);
    }
    return best;
  }

  /* How a scatter plot's points should be drawn so overlapping ones stay visible.
     pts: [{x, y}] in pt; d: diameter in pt. Returns { overlapShare, depth, fill: 'solid'|'open', alpha }.
     depth is the 90th percentile, over points, of how many points cover that point's centre (itself included). */
  function scatterMarks(pts, d) {
    const n = pts.length;
    if (!n) return { overlapShare: 0, depth: 0, fill: 'solid', alpha: 1 };
    const cell = new Map(), key = (i, j) => i + ',' + j;
    pts.forEach((p, i) => { const k = key(Math.floor(p.x / d), Math.floor(p.y / d)); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(i); });
    const counts = pts.map(p => {
      const ci = Math.floor(p.x / d), cj = Math.floor(p.y / d); let c = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of cell.get(key(ci + a, cj + b)) || []) {
        if (c >= MAX_DEPTH) break;
        const q = pts[j]; if ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 < d * d - 1e-6) c++;
      }
      return c;   // includes the point itself
    });
    const overlapShare = counts.filter(c => c > 1).length / n;
    const sorted = counts.slice().sort((a, b) => a - b), depth = sorted[Math.min(n - 1, Math.ceil(0.9 * n) - 1)];
    if (overlapShare <= 0.05) return { overlapShare, depth, fill: 'solid', alpha: 1 };
    if (depth <= 3 && n <= 200) return { overlapShare, depth, fill: 'open', alpha: 1 };
    const alpha = Math.min(0.8, Math.max(0.1, 1 - Math.pow(0.1, 1 / depth)));
    return { overlapShare, depth, fill: 'solid', alpha: Math.round(alpha * 100) / 100 };
  }

  F.points = { MAX_SWARM, swarmOffsets, group, dots, overlaps, clearance, scatterMarks, corput };
})(typeof globalThis !== 'undefined' ? globalThis : this);
