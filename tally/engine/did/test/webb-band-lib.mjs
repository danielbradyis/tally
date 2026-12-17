// did-9: the panel shared by webb-band.test.mjs and webb-band-export.mjs (half treated at period 4; seeded noise).
export function panel(n, seed = 7) {
  let s = seed >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32 - 0.5; };
  const d = { id: [], t: [], y: [], g: [] };
  for (let u = 0; u < n; u++) {
    const g = u < Math.ceil(n / 2) ? 4 : 0, a = rnd() * 3;
    for (let t = 1; t <= 6; t++) { d.id.push(u + 1); d.t.push(t); d.g.push(g); d.y.push(a + 0.3 * t + (g && t >= g ? 1.5 : 0) + rnd()); }
  }
  return d;
}
