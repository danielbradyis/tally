// Seeded synthetic data for the supernodal tests, the timing table and the lme4 check (make-sparse-refs.R
// repeats crossed() line for line). Park-Miller generator and Box-Muller normals, as in block.test.mjs.
// Crossed: g (ng levels) by h (nh levels) by w (3 levels), each row a random cell, some cells empty.
// Nested: plots p within blocks b (4 to 6 each), subplots s within plots (2 or 3), 1 to 3 rows each.
export function crossed(seed, ng, nh, rows) {
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const norm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const ug = Array.from({ length: ng }, () => [norm(), 0.4 * norm()]), uh = Array.from({ length: nh }, () => 0.7 * norm()), uw = [0.5 * norm(), 0.5 * norm(), 0.5 * norm()];
  const d = { y: [], g: [], h: [], w: [], arm: [], t: [] };
  for (let i = 0; i < rows; i++) {
    const g = Math.floor(rnd() * ng), h = Math.floor(rnd() * nh), w = Math.floor(rnd() * 3), t = 4 * rnd(), arm = ['a', 'b'][Math.floor(rnd() * 2)];
    d.g.push('g' + g); d.h.push('h' + h); d.w.push('w' + w); d.t.push(t); d.arm.push(arm);
    d.y.push(1 + 0.5 * (arm === 'b') + 0.3 * t + ug[g][0] + ug[g][1] * t + uh[h] + uw[w] + 0.8 * norm());
  }
  return d;
}
export function nested(seed, nb) {
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const norm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const d = { y: [], b: [], p: [], s: [], arm: [], t: [] };
  for (let b = 0; b < nb; b++) {
    const ub = norm(), sb = 0.3 * norm(), np = 4 + Math.floor(rnd() * 3);
    for (let p = 0; p < np; p++) {
      const up = 0.6 * norm(), ns = 2 + Math.floor(rnd() * 2), arm = ['a', 'b', 'c'][p % 3];
      for (let s = 0; s < ns; s++) {
        const us = 0.4 * norm(), nr = 1 + Math.floor(rnd() * 3);
        for (let r = 0; r < nr; r++) {
          const t = r + rnd();
          d.b.push('b' + b); d.p.push('p' + p); d.s.push('s' + s); d.arm.push(arm); d.t.push(t);
          d.y.push(2 + (arm === 'b') - 0.5 * (arm === 'c') + 0.2 * t + ub + sb * t + up + us + 0.5 * norm());
        }
      }
    }
  }
  return d;
}
// Balanced three-level nesting for the timing table: n1 blocks, n2 plots in each, n3 subplots in each plot, r rows each.
export function nested3(seed, n1, n2, n3, r) {
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const norm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const d = { y: [], b: [], p: [], s: [], arm: [], t: [] };
  for (let b = 0; b < n1; b++) {
    const ub = norm();
    for (let p = 0; p < n2; p++) {
      const up = 0.6 * norm(), arm = ['a', 'b', 'c'][p % 3];
      for (let s = 0; s < n3; s++) {
        const us = 0.4 * norm();
        for (let k = 0; k < r; k++) { const t = k + rnd(); d.b.push('b' + b); d.p.push('p' + p); d.s.push('s' + s); d.arm.push(arm); d.t.push(t); d.y.push(2 + (arm === 'b') + 0.2 * t + ub + up + us + 0.5 * norm()); }
      }
    }
  }
  return d;
}
