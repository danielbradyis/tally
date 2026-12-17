// Synthetic panel shared with lm6-refs.R: the same integer generator (Park and Miller 1988,
// s <- s * 16807 mod 2^31 - 1, exact in doubles) and the same operation order in both languages,
// so R and JavaScript build bit-identical data without storing it.
export function panel(U, T, seed) {
  let s = seed;
  const u01 = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const nrm = () => u01() + u01() + u01() + u01() - 2;
  const au = [], at = [];
  for (let u = 0; u < U; u++) au.push(nrm());
  for (let t = 0; t < T; t++) at.push(nrm());
  const d = { unit: [], time: [], region: [], grp: [], x1: [], x2: [], w: [], y: [] };
  for (let u = 0; u < U; u++) for (let t = 0; t < T; t++) {
    if (u01() <= 0.15) continue;
    const x1 = nrm() + au[u], x2 = nrm() + at[t], g = Math.floor(u01() * 20), w = 0.5 + u01(), e = nrm();
    d.unit.push('u' + u); d.time.push('t' + t); d.region.push('r' + (u % 100)); d.grp.push('g' + g);
    d.x1.push(x1); d.x2.push(x2); d.w.push(w);
    d.y.push(0.3 * x1 - x2 + au[u] + at[t] + e * (1 + Math.abs(x1) / 2));
  }
  return d;
}
